import { AiArchitectureProposal, AiStatusResponse } from '../../src/types/ai';
import { parseAndValidateAiProposal } from '../../src/utils/aiValidation';
import { AiServerConfig } from './config';
import { buildGenerationPrompts } from './prompt';
import { AiProviderAdapter, AiProviderError, AiProviderUsage } from './provider';
import { GeminiProviderAdapter } from './providers/gemini';
import {
  checkAiRateLimit,
  checkAuthFailureLimit,
  checkGlobalDailyCeiling,
  recordAuthFailure,
} from './rateLimit';
import {
  extractClientIdentifier,
  validateGenerateRequestBody,
  verifyAccessToken,
} from './security';
import {
  buildClearSessionCookieHeader,
  buildSessionSetCookieHeader,
  createSignedSessionToken,
  extractSessionCookie,
  verifySignedSessionToken,
} from './session';

export interface HttpHandlerResult<T = unknown> {
  status: number;
  headers?: Record<string, string>;
  body: T;
}

export interface HttpRequestInput {
  method: string;
  headers: Record<string, string | string[] | undefined>;
  body?: unknown;
  remoteAddress?: string;
}

export interface AiGenerateSuccessBody {
  proposal: AiArchitectureProposal;
  stats: {
    totalDiagrams: number;
    totalNodes: number;
    totalEdges: number;
  };
  meta: {
    provider: string;
    model: string;
    latencyMs?: number;
    usage?: AiProviderUsage;
    remainingRequests: number;
    rateLimitPerHour: number;
    dailyRemaining: number;
    dailyLimit: number;
  };
}

export interface AiSessionSuccessBody {
  authenticated: boolean;
  expiresAt?: number;
}

export interface AiErrorBody {
  error: string;
  code: string;
  details?: string[];
}

function extractClientIp(
  headers: Record<string, string | string[] | undefined>,
  fallbackIp = 'local'
): string {
  const xff = headers['x-forwarded-for'];
  const rawIp = Array.isArray(xff) ? xff[0] : xff?.split(',')[0]?.trim();
  return rawIp || fallbackIp;
}

function getConfigurationFailureReason(config: AiServerConfig): {
  reason: string;
  code: string;
} | undefined {
  if (config.killSwitch) {
    return {
      reason: 'AI Documentarian has been disabled via server kill switch.',
      code: 'AI_DISABLED',
    };
  }
  if (!config.enabled) {
    return {
      reason: 'AI Documentarian is currently disabled on this server.',
      code: 'AI_DISABLED',
    };
  }
  if (!config.geminiApiKey) {
    return {
      reason: 'AI provider credentials are not configured.',
      code: 'AI_UNAVAILABLE',
    };
  }
  if (config.isProduction) {
    if (!config.accessToken) {
      return {
        reason: 'AI access control is not configured for production.',
        code: 'AI_UNAVAILABLE',
      };
    }
    if (!config.upstashRedisUrl || !config.upstashRedisToken) {
      return {
        reason: 'Distributed rate limiting is not configured for production.',
        code: 'AI_UNAVAILABLE',
      };
    }
  }
  return undefined;
}

export function handleAiStatus(
  config: AiServerConfig,
  headers: Record<string, string | string[] | undefined> = {},
  nowMs = Date.now()
): HttpHandlerResult<AiStatusResponse> {
  const failure = getConfigurationFailureReason(config);
  const configured = !failure;
  const requiresAccessToken = Boolean(config.accessToken) || config.isProduction;

  let authenticated = !requiresAccessToken;
  let sessionExpiresAt: number | undefined;
  if (requiresAccessToken && configured) {
    const cookieToken = extractSessionCookie(headers);
    const verified = verifySignedSessionToken(cookieToken, config, nowMs);
    if (verified.valid) {
      authenticated = true;
      sessionExpiresAt = verified.payload.exp * 1000;
    }
  }

  return {
    status: 200,
    headers: {
      'Cache-Control': 'no-store',
    },
    body: {
      enabled: config.enabled,
      configured,
      requiresAccessToken,
      authenticated,
      ...(sessionExpiresAt ? { sessionExpiresAt } : {}),
      provider: 'gemini',
      model: config.model,
      limits: config.limits,
      ...(failure ? { reason: failure.reason } : {}),
    },
  };
}

/**
 * POST /api/ai/session — Exchanges a consultant access code for a short-lived HttpOnly,
 * Secure (in prod), SameSite=Strict signed session cookie. Rate-limits failed attempts.
 * DELETE /api/ai/session — Clears the session cookie.
 */
export async function handleAiSession(
  req: HttpRequestInput,
  config: AiServerConfig,
  deps?: {
    fetchImpl?: typeof fetch;
    nowMs?: number;
  }
): Promise<HttpHandlerResult<AiSessionSuccessBody | AiErrorBody>> {
  if (req.method === 'DELETE') {
    return {
      status: 200,
      headers: {
        'Cache-Control': 'no-store',
        'Set-Cookie': buildClearSessionCookieHeader(config),
      },
      body: { authenticated: false },
    };
  }

  if (req.method !== 'POST') {
    return {
      status: 405,
      body: { error: 'Method not allowed. Use POST or DELETE.', code: 'METHOD_NOT_ALLOWED' },
    };
  }

  const configFailure = getConfigurationFailureReason(config);
  if (configFailure) {
    return {
      status: 503,
      body: { error: configFailure.reason, code: configFailure.code },
    };
  }

  const ip = extractClientIp(req.headers, req.remoteAddress || 'local');

  // 1. Check whether this IP is already locked out due to failed attempts
  const preCheck = await checkAuthFailureLimit(ip, config, deps?.fetchImpl);
  if (!preCheck.allowed) {
    return {
      status: preCheck.statusCode || 429,
      headers: {
        'Cache-Control': 'no-store',
        'Retry-After': String(preCheck.resetAfterSeconds),
      },
      body: {
        error: preCheck.error || 'Too many failed access-code attempts.',
        code:
          preCheck.statusCode === 503 ? 'RATE_LIMITER_UNAVAILABLE' : 'AUTH_RATE_LIMITED',
      },
    };
  }

  const rawBody =
    req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
  const accessCode = typeof rawBody.accessCode === 'string' ? rawBody.accessCode : '';

  const authResult = verifyAccessToken(accessCode, config);
  if (!authResult.ok) {
    const failureRecord = await recordAuthFailure(ip, config, deps?.fetchImpl);
    if (!failureRecord.allowed) {
      return {
        status: failureRecord.statusCode || 429,
        headers: {
          'Cache-Control': 'no-store',
          'Retry-After': String(failureRecord.resetAfterSeconds),
        },
        body: {
          error: failureRecord.error || 'Too many failed access-code attempts.',
          code:
            failureRecord.statusCode === 503
              ? 'RATE_LIMITER_UNAVAILABLE'
              : 'AUTH_RATE_LIMITED',
        },
      };
    }

    return {
      status: 401,
      headers: { 'Cache-Control': 'no-store' },
      body: {
        error: authResult.error || 'Invalid AI access code.',
        code: 'UNAUTHORIZED',
      },
    };
  }

  const nowMs = deps?.nowMs ?? Date.now();
  const { token, payload } = createSignedSessionToken(config, nowMs);

  return {
    status: 200,
    headers: {
      'Cache-Control': 'no-store',
      'Set-Cookie': buildSessionSetCookieHeader(token, config),
    },
    body: {
      authenticated: true,
      expiresAt: payload.exp * 1000,
    },
  };
}

export async function handleAiGenerate(
  req: HttpRequestInput,
  config: AiServerConfig,
  deps?: {
    provider?: AiProviderAdapter;
    fetchImpl?: typeof fetch;
    nowMs?: number;
  }
): Promise<HttpHandlerResult<AiGenerateSuccessBody | AiErrorBody>> {
  if (req.method !== 'POST') {
    return {
      status: 405,
      body: {
        error: 'Method not allowed. Use POST.',
        code: 'METHOD_NOT_ALLOWED',
      },
    };
  }

  const configFailure = getConfigurationFailureReason(config);
  if (configFailure) {
    return {
      status: 503,
      body: {
        error: configFailure.reason,
        code: configFailure.code,
      },
    };
  }

  const nowMs = deps?.nowMs ?? Date.now();
  const requiresAccessToken = Boolean(config.accessToken) || config.isProduction;
  let sessionSubject = 'local-dev';

  // 1. Authenticate via signed HttpOnly session cookie
  if (requiresAccessToken) {
    const cookieToken = extractSessionCookie(req.headers);
    const verified = verifySignedSessionToken(cookieToken, config, nowMs);
    if (!verified.valid) {
      const errorMsg =
        verified.reason === 'expired'
          ? 'Your AI session has expired. Please re-enter your consultant access code.'
          : 'Authentication required. Unlock an AI session with your consultant access code.';
      return {
        status: 401,
        headers: {
          'Cache-Control': 'no-store',
          ...(verified.reason === 'expired'
            ? { 'Set-Cookie': buildClearSessionCookieHeader(config) }
            : {}),
        },
        body: {
          error: errorMsg,
          code: verified.reason === 'expired' ? 'SESSION_EXPIRED' : 'UNAUTHORIZED',
        },
      };
    }
    sessionSubject = verified.payload.sid;
  }

  // 2. Per-client hourly rate limiting (fail-closed in production)
  const clientId = `${extractClientIdentifier(req.headers, req.remoteAddress || 'local')}:${sessionSubject}`;
  const rateLimit = await checkAiRateLimit(clientId, config, deps?.fetchImpl);
  if (!rateLimit.allowed) {
    return {
      status: rateLimit.statusCode || 429,
      headers: {
        'Retry-After': String(rateLimit.resetAfterSeconds),
        'X-RateLimit-Limit': String(rateLimit.limit),
        'X-RateLimit-Remaining': '0',
      },
      body: {
        error: rateLimit.error || 'Rate limit exceeded.',
        code: rateLimit.statusCode === 503 ? 'RATE_LIMITER_UNAVAILABLE' : 'RATE_LIMITED',
      },
    };
  }

  // 3. Global daily AI usage ceiling across serverless instances (fail-closed in production)
  const dailyCheck = await checkGlobalDailyCeiling(
    config,
    deps?.fetchImpl,
    new Date(nowMs)
  );
  if (!dailyCheck.allowed) {
    return {
      status: dailyCheck.statusCode || 429,
      headers: {
        'Retry-After': String(dailyCheck.resetAfterSeconds),
      },
      body: {
        error: dailyCheck.error || 'Global daily AI usage ceiling reached.',
        code:
          dailyCheck.statusCode === 503
            ? 'RATE_LIMITER_UNAVAILABLE'
            : 'DAILY_LIMIT_EXCEEDED',
      },
    };
  }

  // 4. Input validation & payload size limit
  const bodyValidation = validateGenerateRequestBody(req.body);
  if (!bodyValidation.ok) {
    const isTooLarge = bodyValidation.error.includes('too large');
    return {
      status: isTooLarge ? 413 : 400,
      body: {
        error: bodyValidation.error,
        code: isTooLarge ? 'PAYLOAD_TOO_LARGE' : 'INVALID_REQUEST',
      },
    };
  }

  // 5. Build prompt and invoke swappable AI provider
  const { systemPrompt, userPrompt } = buildGenerationPrompts(
    bodyValidation.data,
    config.limits
  );
  const provider =
    deps?.provider || new GeminiProviderAdapter(config.geminiApiKey, config.model);

  let rawText: string;
  let usedModel: string;
  let usedProvider: string;
  let latencyMs: number | undefined;
  let usage: AiProviderUsage | undefined;
  try {
    const result = await provider.generateJson({
      systemPrompt,
      userPrompt,
      maxOutputTokens: config.limits.maxOutputTokens,
      timeoutMs: 25_000,
    });
    rawText = result.rawText;
    usedModel = result.model;
    usedProvider = result.provider;
    latencyMs = result.latencyMs;
    usage = result.usage;
  } catch (err) {
    if (err instanceof AiProviderError) {
      return {
        status: err.statusCode,
        body: {
          error: err.message,
          code: err.code,
        },
      };
    }
    return {
      status: 502,
      body: {
        error: 'The AI provider failed to generate a response.',
        code: 'PROVIDER_ERROR',
      },
    };
  }

  // 6. Strict schema + graph + total complexity validation on untrusted AI output
  const validation = parseAndValidateAiProposal(rawText, config.limits);
  if (!validation.valid || !validation.proposal) {
    return {
      status: 502,
      body: {
        error:
          'The AI response did not pass architecture validation and was rejected to protect your workspace.',
        code: 'INVALID_AI_OUTPUT',
        details: validation.errors.slice(0, 8),
      },
    };
  }

  return {
    status: 200,
    headers: {
      'Cache-Control': 'no-store',
      'X-RateLimit-Limit': String(rateLimit.limit),
      'X-RateLimit-Remaining': String(rateLimit.remaining),
    },
    body: {
      proposal: validation.proposal,
      stats: validation.stats,
      meta: {
        provider: usedProvider,
        model: usedModel,
        ...(latencyMs !== undefined ? { latencyMs } : {}),
        ...(usage ? { usage } : {}),
        remainingRequests: rateLimit.remaining,
        rateLimitPerHour: rateLimit.limit,
        dailyRemaining: dailyCheck.remaining,
        dailyLimit: dailyCheck.limit,
      },
    },
  };
}
