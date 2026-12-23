import {
  AiArchitectureProposal,
  AiGenerateRequest,
  AiStatusResponse,
} from '../types/ai';

const SESSION_TOKEN_KEY = 'revops_blueprint_ai_access_token';

export interface AiGenerateResponse {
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

export class AiClientError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: string[];

  constructor(message: string, status: number, code: string, details?: string[]) {
    super(message);
    this.name = 'AiClientError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function getSessionAiToken(): string {
  try {
    return window.sessionStorage.getItem(SESSION_TOKEN_KEY) || '';
  } catch {
    return '';
  }
}

export function setSessionAiToken(token: string): void {
  try {
    const trimmed = token.trim();
    if (!trimmed) {
      window.sessionStorage.removeItem(SESSION_TOKEN_KEY);
    } else {
      window.sessionStorage.setItem(SESSION_TOKEN_KEY, trimmed);
    }
  } catch {
    // Ignore storage failures in restricted browser environments
  }
}

export async function getAiStatus(signal?: AbortSignal): Promise<AiStatusResponse> {
  let res: Response;
  try {
    res = await fetch('/api/ai/status', {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal,
    });
  } catch {
    return {
      enabled: false,
      configured: false,
      requiresAccessToken: false,
      provider: 'gemini',
      model: 'gemini-2.5-flash',
      limits: {
        maxTotalNodes: 60,
        maxTotalEdges: 90,
        maxDiagrams: 5,
        maxOutputTokens: 6144,
      },
      reason: 'AI service endpoint is unreachable. Manual diagramming remains fully available.',
    };
  }

  if (!res.ok) {
    return {
      enabled: false,
      configured: false,
      requiresAccessToken: false,
      provider: 'gemini',
      model: 'gemini-2.5-flash',
      limits: {
        maxTotalNodes: 60,
        maxTotalEdges: 90,
        maxDiagrams: 5,
        maxOutputTokens: 6144,
      },
      reason: `AI service unavailable (HTTP ${res.status}). Manual diagramming remains fully available.`,
    };
  }

  return (await res.json()) as AiStatusResponse;
}

export async function generateArchitecture(
  request: AiGenerateRequest,
  accessToken?: string,
  signal?: AbortSignal
): Promise<AiGenerateResponse> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };
  if (accessToken && accessToken.trim()) {
    headers['x-ai-access-token'] = accessToken.trim();
  }

  let res: Response;
  try {
    res = await fetch('/api/ai/generate', {
      method: 'POST',
      headers,
      body: JSON.stringify(request),
      signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new AiClientError('Generation canceled.', 0, 'ABORTED');
    }
    throw new AiClientError(
      'Unable to reach the AI Documentarian service. Check your connection or continue manually.',
      0,
      'NETWORK_ERROR'
    );
  }

  let payload: Record<string, unknown> = {};
  try {
    payload = (await res.json()) as Record<string, unknown>;
  } catch {
    // Non-JSON response
  }

  if (!res.ok) {
    const message =
      typeof payload.error === 'string'
        ? payload.error
        : `AI generation failed (HTTP ${res.status}).`;
    const code = typeof payload.code === 'string' ? payload.code : 'HTTP_ERROR';
    const details = Array.isArray(payload.details)
      ? payload.details.filter((d): d is string => typeof d === 'string')
      : undefined;
    throw new AiClientError(message, res.status, code, details);
  }

  return payload as unknown as AiGenerateResponse;
}
