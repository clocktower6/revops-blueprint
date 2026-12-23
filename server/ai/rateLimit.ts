import { AiServerConfig } from './config';

export interface RateLimitCheckResult {
  allowed: boolean;
  statusCode?: 429 | 503;
  remaining: number;
  limit: number;
  resetAfterSeconds: number;
  error?: string;
}

const HOUR_WINDOW_SECONDS = 3600;
const AUTH_WINDOW_SECONDS = 900; // 15 minutes
const DAY_WINDOW_SECONDS = 90_000; // 25h TTL for UTC daily key

const localDevBuckets = new Map<string, { count: number; resetAt: number }>();

export function resetLocalDevRateLimiter(): void {
  localDevBuckets.clear();
}

function getLocalDevCounter(key: string, windowSeconds: number, increment: boolean): {
  count: number;
  resetAfterSeconds: number;
} {
  const now = Date.now();
  const existing = localDevBuckets.get(key);

  if (!existing || now >= existing.resetAt) {
    if (!increment) {
      return { count: 0, resetAfterSeconds: windowSeconds };
    }
    localDevBuckets.set(key, { count: 1, resetAt: now + windowSeconds * 1000 });
    return { count: 1, resetAfterSeconds: windowSeconds };
  }

  if (increment) {
    existing.count += 1;
  }
  const resetAfterSeconds = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
  return { count: existing.count, resetAfterSeconds };
}

async function runRedisPipeline(
  config: AiServerConfig,
  commands: string[][],
  fetchImpl: typeof fetch
): Promise<Array<{ result?: number | string | null; error?: string }>> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4000);
  try {
    const res = await fetchImpl(`${config.upstashRedisUrl}/pipeline`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.upstashRedisToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(commands),
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`Redis REST status ${res.status}`);
    }
    return (await res.json()) as Array<{ result?: number | string | null; error?: string }>;
  } finally {
    clearTimeout(timer);
  }
}

async function incrementDistributedCounter(
  redisKey: string,
  windowSeconds: number,
  config: AiServerConfig,
  fetchImpl: typeof fetch
): Promise<{ ok: true; count: number; resetAfterSeconds: number } | { ok: false }> {
  const hasDistributed = Boolean(config.upstashRedisUrl && config.upstashRedisToken);
  if (!hasDistributed) {
    if (config.isProduction) {
      return { ok: false };
    }
    const local = getLocalDevCounter(redisKey, windowSeconds, true);
    return { ok: true, count: local.count, resetAfterSeconds: local.resetAfterSeconds };
  }

  try {
    const payload = await runRedisPipeline(
      config,
      [
        ['INCR', redisKey],
        ['EXPIRE', redisKey, String(windowSeconds), 'NX'],
        ['TTL', redisKey],
      ],
      fetchImpl
    );
    const count = Number(payload?.[0]?.result ?? NaN);
    const ttl = Number(payload?.[2]?.result ?? windowSeconds);
    if (!Number.isFinite(count)) {
      throw new Error('Invalid Redis INCR response');
    }
    return {
      ok: true,
      count,
      resetAfterSeconds: ttl > 0 ? ttl : windowSeconds,
    };
  } catch {
    if (config.isProduction) {
      return { ok: false };
    }
    const local = getLocalDevCounter(redisKey, windowSeconds, true);
    return { ok: true, count: local.count, resetAfterSeconds: local.resetAfterSeconds };
  }
}

async function readDistributedCounter(
  redisKey: string,
  windowSeconds: number,
  config: AiServerConfig,
  fetchImpl: typeof fetch
): Promise<{ ok: true; count: number; resetAfterSeconds: number } | { ok: false }> {
  const hasDistributed = Boolean(config.upstashRedisUrl && config.upstashRedisToken);
  if (!hasDistributed) {
    if (config.isProduction) {
      return { ok: false };
    }
    const local = getLocalDevCounter(redisKey, windowSeconds, false);
    return { ok: true, count: local.count, resetAfterSeconds: local.resetAfterSeconds };
  }

  try {
    const payload = await runRedisPipeline(
      config,
      [
        ['GET', redisKey],
        ['TTL', redisKey],
      ],
      fetchImpl
    );
    const raw = payload?.[0]?.result;
    const count = raw === null || raw === undefined ? 0 : Number(raw);
    const ttl = Number(payload?.[1]?.result ?? windowSeconds);
    if (!Number.isFinite(count)) {
      throw new Error('Invalid Redis GET response');
    }
    return {
      ok: true,
      count,
      resetAfterSeconds: ttl > 0 ? ttl : windowSeconds,
    };
  } catch {
    if (config.isProduction) {
      return { ok: false };
    }
    const local = getLocalDevCounter(redisKey, windowSeconds, false);
    return { ok: true, count: local.count, resetAfterSeconds: local.resetAfterSeconds };
  }
}

/**
 * Per-client hourly AI generation rate limiter.
 * Fails closed (503) in production if distributed Redis is unconfigured or unreachable.
 */
export async function checkAiRateLimit(
  identifier: string,
  config: AiServerConfig,
  fetchImpl: typeof fetch = fetch
): Promise<RateLimitCheckResult> {
  const limit = config.rateLimitPerHour;
  const redisKey = `revops_ai_rl:${identifier}`;
  const res = await incrementDistributedCounter(redisKey, HOUR_WINDOW_SECONDS, config, fetchImpl);
  if (!res.ok) {
    return {
      allowed: false,
      statusCode: 503,
      remaining: 0,
      limit,
      resetAfterSeconds: HOUR_WINDOW_SECONDS,
      error:
        'AI service temporarily unavailable: distributed rate limiter is not available in production.',
    };
  }

  if (res.count > limit) {
    return {
      allowed: false,
      statusCode: 429,
      remaining: 0,
      limit,
      resetAfterSeconds: res.resetAfterSeconds,
      error: `Rate limit exceeded (${limit} requests/hour). Please retry in ${Math.ceil(
        res.resetAfterSeconds / 60
      )} minute(s).`,
    };
  }

  return {
    allowed: true,
    remaining: Math.max(0, limit - res.count),
    limit,
    resetAfterSeconds: res.resetAfterSeconds,
  };
}

/**
 * Checks whether an IP is currently locked out from unsuccessful access-code attempts.
 */
export async function checkAuthFailureLimit(
  ip: string,
  config: AiServerConfig,
  fetchImpl: typeof fetch = fetch
): Promise<RateLimitCheckResult> {
  const limit = config.authMaxFailuresPer15m;
  const redisKey = `revops_ai_auth_fail:${ip}`;
  const res = await readDistributedCounter(redisKey, AUTH_WINDOW_SECONDS, config, fetchImpl);
  if (!res.ok) {
    return {
      allowed: false,
      statusCode: 503,
      remaining: 0,
      limit,
      resetAfterSeconds: AUTH_WINDOW_SECONDS,
      error:
        'AI authentication temporarily unavailable: distributed rate limiter is not available in production.',
    };
  }

  if (res.count >= limit) {
    return {
      allowed: false,
      statusCode: 429,
      remaining: 0,
      limit,
      resetAfterSeconds: res.resetAfterSeconds,
      error: `Too many failed access-code attempts. Please retry in ${Math.ceil(
        res.resetAfterSeconds / 60
      )} minute(s).`,
    };
  }

  return {
    allowed: true,
    remaining: Math.max(0, limit - res.count),
    limit,
    resetAfterSeconds: res.resetAfterSeconds,
  };
}

/**
 * Records an unsuccessful access-code attempt for the given IP.
 */
export async function recordAuthFailure(
  ip: string,
  config: AiServerConfig,
  fetchImpl: typeof fetch = fetch
): Promise<RateLimitCheckResult> {
  const limit = config.authMaxFailuresPer15m;
  const redisKey = `revops_ai_auth_fail:${ip}`;
  const res = await incrementDistributedCounter(redisKey, AUTH_WINDOW_SECONDS, config, fetchImpl);
  if (!res.ok) {
    return {
      allowed: false,
      statusCode: 503,
      remaining: 0,
      limit,
      resetAfterSeconds: AUTH_WINDOW_SECONDS,
      error:
        'AI authentication temporarily unavailable: distributed rate limiter is not available in production.',
    };
  }

  if (res.count >= limit) {
    return {
      allowed: false,
      statusCode: 429,
      remaining: 0,
      limit,
      resetAfterSeconds: res.resetAfterSeconds,
      error: `Too many failed access-code attempts. Please retry in ${Math.ceil(
        res.resetAfterSeconds / 60
      )} minute(s).`,
    };
  }

  return {
    allowed: true,
    remaining: Math.max(0, limit - res.count),
    limit,
    resetAfterSeconds: res.resetAfterSeconds,
  };
}

/**
 * Enforces a configurable global daily AI usage ceiling across all serverless instances.
 * Fails closed (503) in production if distributed Redis is unconfigured or unreachable.
 */
export async function checkGlobalDailyCeiling(
  config: AiServerConfig,
  fetchImpl: typeof fetch = fetch,
  nowDate = new Date()
): Promise<RateLimitCheckResult> {
  const limit = config.dailyGlobalLimit;
  const utcDay = nowDate.toISOString().slice(0, 10); // YYYY-MM-DD
  const redisKey = `revops_ai_daily:${utcDay}`;

  const res = await incrementDistributedCounter(redisKey, DAY_WINDOW_SECONDS, config, fetchImpl);
  if (!res.ok) {
    return {
      allowed: false,
      statusCode: 503,
      remaining: 0,
      limit,
      resetAfterSeconds: DAY_WINDOW_SECONDS,
      error:
        'AI service temporarily unavailable: distributed usage ceiling store is not available in production.',
    };
  }

  if (res.count > limit) {
    return {
      allowed: false,
      statusCode: 429,
      remaining: 0,
      limit,
      resetAfterSeconds: res.resetAfterSeconds,
      error: `Global daily AI usage ceiling (${limit} requests/day) has been reached. Manual diagramming remains fully available.`,
    };
  }

  return {
    allowed: true,
    remaining: Math.max(0, limit - res.count),
    limit,
    resetAfterSeconds: res.resetAfterSeconds,
  };
}
