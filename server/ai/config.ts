import { AiGenerationLimits, DEFAULT_AI_LIMITS } from '../../src/types/ai';

export interface AiServerConfig {
  enabled: boolean;
  killSwitch: boolean;
  isProduction: boolean;
  geminiApiKey: string;
  model: string;
  accessToken: string;
  sessionSecret: string;
  sessionTtlSeconds: number;
  rateLimitPerHour: number;
  authMaxFailuresPer15m: number;
  dailyGlobalLimit: number;
  upstashRedisUrl: string;
  upstashRedisToken: string;
  limits: AiGenerationLimits;
}

function parsePositiveInt(raw: string | undefined, fallback: number, min: number, max: number): number {
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed) || parsed < min) return fallback;
  return Math.min(parsed, max);
}

export function loadAiServerConfig(
  env: Record<string, string | undefined> = process.env
): AiServerConfig {
  const isProduction = env.VERCEL === '1' || env.NODE_ENV === 'production';
  const killSwitch = env.AI_KILL_SWITCH === 'true';
  const enabled = !killSwitch && env.AI_ENABLED === 'true';

  return {
    enabled,
    killSwitch,
    isProduction,
    geminiApiKey: (env.GEMINI_API_KEY || '').trim(),
    model: (env.AI_MODEL || 'gemini-2.5-flash').trim(),
    accessToken: (env.AI_ACCESS_TOKEN || '').trim(),
    sessionSecret: (env.AI_SESSION_SECRET || '').trim(),
    sessionTtlSeconds: parsePositiveInt(env.AI_SESSION_TTL_SECONDS, 3600, 60, 28800),
    rateLimitPerHour: parsePositiveInt(env.AI_RATE_LIMIT_PER_HOUR, 20, 1, 500),
    authMaxFailuresPer15m: parsePositiveInt(env.AI_AUTH_MAX_FAILURES_PER_15M, 5, 1, 50),
    dailyGlobalLimit: parsePositiveInt(env.AI_DAILY_GLOBAL_LIMIT, 100, 1, 10000),
    upstashRedisUrl: (env.UPSTASH_REDIS_REST_URL || '').trim().replace(/\/+$/, ''),
    upstashRedisToken: (env.UPSTASH_REDIS_REST_TOKEN || '').trim(),
    limits: {
      maxTotalNodes: parsePositiveInt(
        env.AI_MAX_TOTAL_NODES,
        DEFAULT_AI_LIMITS.maxTotalNodes,
        5,
        200
      ),
      maxTotalEdges: parsePositiveInt(
        env.AI_MAX_TOTAL_EDGES,
        DEFAULT_AI_LIMITS.maxTotalEdges,
        5,
        300
      ),
      maxDiagrams: parsePositiveInt(
        env.AI_MAX_DIAGRAMS,
        DEFAULT_AI_LIMITS.maxDiagrams,
        1,
        15
      ),
      maxOutputTokens: parsePositiveInt(
        env.AI_MAX_OUTPUT_TOKENS,
        DEFAULT_AI_LIMITS.maxOutputTokens,
        1024,
        16384
      ),
    },
  };
}
