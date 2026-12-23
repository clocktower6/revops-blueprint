import {
  AiArchitectureProposal,
  AiGenerateRequest,
  AiStatusResponse,
} from '../types/ai';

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
    latencyMs?: number;
    usage?: {
      promptTokens?: number;
      outputTokens?: number;
      totalTokens?: number;
    };
    remainingRequests: number;
    rateLimitPerHour: number;
    dailyRemaining?: number;
    dailyLimit?: number;
  };
}

export interface AiSessionResponse {
  authenticated: boolean;
  expiresAt?: number;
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

export async function getAiStatus(signal?: AbortSignal): Promise<AiStatusResponse> {
  let res: Response;
  try {
    res = await fetch('/api/ai/status', {
      method: 'GET',
      credentials: 'same-origin',
      headers: { Accept: 'application/json' },
      signal,
    });
  } catch {
    return {
      enabled: false,
      configured: false,
      requiresAccessToken: false,
      authenticated: false,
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
      authenticated: false,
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

/**
 * Exchanges the consultant access code for a short-lived HttpOnly session cookie.
 * The original access code is never persisted in sessionStorage or localStorage.
 */
export async function unlockAiSession(
  accessCode: string,
  signal?: AbortSignal
): Promise<AiSessionResponse> {
  let res: Response;
  try {
    res = await fetch('/api/ai/session', {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({ accessCode }),
      signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new AiClientError('Authentication canceled.', 0, 'ABORTED');
    }
    throw new AiClientError(
      'Unable to reach the AI authentication endpoint. Check your connection or continue manually.',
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
        : `Authentication failed (HTTP ${res.status}).`;
    const code = typeof payload.code === 'string' ? payload.code : 'UNAUTHORIZED';
    throw new AiClientError(message, res.status, code);
  }

  return payload as unknown as AiSessionResponse;
}

export async function clearAiSession(): Promise<void> {
  try {
    await fetch('/api/ai/session', {
      method: 'DELETE',
      credentials: 'same-origin',
      headers: { Accept: 'application/json' },
    });
  } catch {
    // Ignore network errors on sign-out
  }
}

export async function generateArchitecture(
  request: AiGenerateRequest,
  signal?: AbortSignal
): Promise<AiGenerateResponse> {
  let res: Response;
  try {
    res = await fetch('/api/ai/generate', {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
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
