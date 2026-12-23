import { AiServerConfig } from './config';

export interface RateLimitCheckResult {
  allowed: boolean;
  statusCode?: 429 | 503;
  remaining: number;
  limit: number;
  resetAfterSeconds: number;
  error?: string;
}

const WINDOW_SECONDS = 3600;
const localDevBuckets = new Map<string, { count: number; resetAt: number }>();

export function resetLocalDevRateLimiter(): void {
  localDevBuckets.clear();
}

function checkLocalDevMemoryLimit(key: string, limit: number): RateLimitCheckResult {
  const now = Date.now();
  const existing = localDevBuckets.get(key);

  if (!existing || now >= existing.resetAt) {
    localDevBuckets.set(key, { count: 1, resetAt: now + WINDOW_SECONDS * 1000 });
    return {
      allowed: true,
      remaining: Math.max(0, limit - 1),
      limit,
      resetAfterSeconds: WINDOW_SECONDS,
    };
  }

  existing.count += 1;
  const resetAfterSeconds = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
  if (existing.count > limit) {
    return {
      allowed: false,
      statusCode: 429,
      remaining: 0,
      limit,
      resetAfterSeconds,
      error: `Rate limit exceeded (${limit} requests/hour). Please retry in ${Math.ceil(
        resetAfterSeconds / 60
      )} minute(s).`,
    };
  }

  return {
    allowed: true,
    remaining: Math.max(0, limit - existing.count),
    limit,
    resetAfterSeconds,
  };
}

/**
 * Enforces rate limiting for AI endpoints.
 * - Uses distributed Upstash Redis REST pipeline when configured.
 * - In production (VERCEL=1 or NODE_ENV=production), FAILS CLOSED (503) if the
 *   distributed rate limiter is unconfigured or unavailable — never falls back to memory.
 * - Permits in-memory rate limiting ONLY during local development.
 */
export async function checkAiRateLimit(
  identifier: string,
  config: AiServerConfig,
  fetchImpl: typeof fetch = fetch
): Promise<RateLimitCheckResult> {
  const limit = config.rateLimitPerHour;
  const redisKey = `revops_ai_rl:${identifier}`;

  const hasDistributed = Boolean(config.upstashRedisUrl && config.upstashRedisToken);

  if (!hasDistributed) {
    if (config.isProduction) {
      return {
        allowed: false,
        statusCode: 503,
        remaining: 0,
        limit,
        resetAfterSeconds: WINDOW_SECONDS,
        error:
          'AI service temporarily unavailable: distributed rate limiting is not configured for production.',
      };
    }
    return checkLocalDevMemoryLimit(redisKey, limit);
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);
    const res = await fetchImpl(`${config.upstashRedisUrl}/pipeline`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.upstashRedisToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify([
        ['INCR', redisKey],
        ['EXPIRE', redisKey, String(WINDOW_SECONDS), 'NX'],
        ['TTL', redisKey],
      ]),
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (!res.ok) {
      throw new Error(`Redis REST status ${res.status}`);
    }

    const payload = (await res.json()) as Array<{ result?: number; error?: string }>;
    const count = Number(payload?.[0]?.result ?? NaN);
    const ttl = Number(payload?.[2]?.result ?? WINDOW_SECONDS);
    if (!Number.isFinite(count)) {
      throw new Error('Invalid Redis INCR response');
    }

    const resetAfterSeconds = ttl > 0 ? ttl : WINDOW_SECONDS;
    if (count > limit) {
      return {
        allowed: false,
        statusCode: 429,
        remaining: 0,
        limit,
        resetAfterSeconds,
        error: `Rate limit exceeded (${limit} requests/hour). Please retry in ${Math.ceil(
          resetAfterSeconds / 60
        )} minute(s).`,
      };
    }

    return {
      allowed: true,
      remaining: Math.max(0, limit - count),
      limit,
      resetAfterSeconds,
    };
  } catch {
    if (config.isProduction) {
      return {
        allowed: false,
        statusCode: 503,
        remaining: 0,
        limit,
        resetAfterSeconds: WINDOW_SECONDS,
        error:
          'AI service temporarily unavailable: distributed rate limiter could not be reached.',
      };
    }
    // Local development fallback only
    return checkLocalDevMemoryLimit(redisKey, limit);
  }
}
