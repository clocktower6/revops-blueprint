export interface AiProviderGenerateInput {
  systemPrompt: string;
  userPrompt: string;
  maxOutputTokens: number;
  timeoutMs?: number;
}

export interface AiProviderUsage {
  promptTokens?: number;
  outputTokens?: number;
  totalTokens?: number;
}

export interface AiProviderGenerateResult {
  rawText: string;
  model: string;
  provider: string;
  latencyMs?: number;
  usage?: AiProviderUsage;
}

export interface AiProviderAdapter {
  readonly name: string;
  readonly model: string;
  generateJson(input: AiProviderGenerateInput): Promise<AiProviderGenerateResult>;
}

export class AiProviderError extends Error {
  readonly code: 'TIMEOUT' | 'PROVIDER_ERROR' | 'UNCONFIGURED';
  readonly statusCode: number;

  constructor(
    message: string,
    code: 'TIMEOUT' | 'PROVIDER_ERROR' | 'UNCONFIGURED' = 'PROVIDER_ERROR',
    statusCode = 502
  ) {
    super(message);
    this.name = 'AiProviderError';
    this.code = code;
    this.statusCode = statusCode;
  }
}
