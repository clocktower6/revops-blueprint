import { AiArchitectureProposal, AiStatusResponse } from '../../src/types/ai';
import { parseAndValidateAiProposal } from '../../src/utils/aiValidation';
import { AiServerConfig } from './config';
import { buildGenerationPrompts } from './prompt';
import { AiProviderAdapter, AiProviderError } from './provider';
import { GeminiProviderAdapter } from './providers/gemini';
import { checkAiRateLimit } from './rateLimit';
import {
  extractClientIdentifier,
  validateGenerateRequestBody,
  verifyAccessToken,
} from './security';

export interface HttpHandlerResult<T = unknown> {
  status: number;
  headers?: Record<string, string>;
  body: T;
}

export interface GenerateHandlerInput {
  method: string;
  headers: Record<string, string | string[] | undefined>;
  body: unknown;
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
    remainingRequests: number;
    rateLimitPerHour: number;
  };
}

export interface AiErrorBody {
  error: string;
  code: string;
  details?: string[];
}

function getConfigurationFailureReason(config: AiServerConfig): string | undefined {
  if (!config.enabled) {
    return 'AI Documentarian is currently disabled on this server.';
  }
  if (!config.geminiApiKey) {
    return 'AI provider credentials are not configured.';
  }
  if (config.isProduction) {
    if (!config.accessToken) {
      return 'AI access control is not configured for production.';
    }
    if (!config.upstashRedisUrl || !config.upstashRedisToken) {
      return 'Distributed rate limiting is not configured for production.';
    }
  }
  return undefined;
}

export function handleAiStatus(config: AiServerConfig): HttpHandlerResult<AiStatusResponse> {
  const failureReason = getConfigurationFailureReason(config);
  const configured = !failureReason;

  return {
    status: 200,
    headers: {
      'Cache-Control': 'no-store',
    },
    body: {
      enabled: config.enabled,
      configured,
      requiresAccessToken: Boolean(config.accessToken) || config.isProduction,
      provider: 'gemini',
      model: config.model,
      limits: config.limits,
      ...(failureReason ? { reason: failureReason } : {}),
    },
  };
}

export async function handleAiGenerate(
  req: GenerateHandlerInput,
  config: AiServerConfig,
  deps?: {
    provider?: AiProviderAdapter;
    fetchImpl?: typeof fetch;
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
        error: configFailure,
        code: 'AI_UNAVAILABLE',
      },
    };
  }

  // 1. Access control (always required in production; optional in local dev if unset)
  const rawToken = req.headers['x-ai-access-token'];
  const providedToken = Array.isArray(rawToken) ? rawToken[0] : rawToken;
  const authResult = verifyAccessToken(providedToken, config);
  if (!authResult.ok) {
    return {
      status: 401,
      body: {
        error: authResult.error || 'Unauthorized.',
        code: 'UNAUTHORIZED',
      },
    };
  }

  // 2. Rate limiting (fail-closed in production when Redis is unavailable)
  const clientId = extractClientIdentifier(req.headers, req.remoteAddress || 'local');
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

  // 3. Input validation & payload size limit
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

  // 4. Build prompt and invoke swappable AI provider
  const { systemPrompt, userPrompt } = buildGenerationPrompts(
    bodyValidation.data,
    config.limits
  );
  const provider =
    deps?.provider || new GeminiProviderAdapter(config.geminiApiKey, config.model);

  let rawText: string;
  let usedModel: string;
  let usedProvider: string;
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

  // 5. Strict schema + graph + total complexity validation on untrusted AI output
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
        remainingRequests: rateLimit.remaining,
        rateLimitPerHour: rateLimit.limit,
      },
    },
  };
}
