import { GoogleGenAI } from '@google/genai';
import {
  AiProviderAdapter,
  AiProviderError,
  AiProviderGenerateInput,
  AiProviderGenerateResult,
} from '../provider';

export class GeminiProviderAdapter implements AiProviderAdapter {
  readonly name = 'gemini';
  readonly model: string;
  private readonly apiKey: string;

  constructor(apiKey: string, model = 'gemini-2.5-flash') {
    this.apiKey = apiKey;
    this.model = model;
  }

  async generateJson(input: AiProviderGenerateInput): Promise<AiProviderGenerateResult> {
    if (!this.apiKey) {
      throw new AiProviderError('Gemini API key is not configured.', 'UNCONFIGURED', 503);
    }

    const ai = new GoogleGenAI({ apiKey: this.apiKey });
    const timeoutMs = input.timeoutMs ?? 25_000;
    const startedAt = Date.now();

    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const responsePromise = ai.models.generateContent({
        model: this.model,
        contents: input.userPrompt,
        config: {
          systemInstruction: input.systemPrompt,
          responseMimeType: 'application/json',
          temperature: 0.2,
          maxOutputTokens: input.maxOutputTokens,
        },
      });

      const timeoutPromise = new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          reject(
            new AiProviderError(
              'The AI provider timed out before completing the blueprint. Please try again with a slightly shorter description.',
              'TIMEOUT',
              504
            )
          );
        }, timeoutMs);
      });

      const response = await Promise.race([responsePromise, timeoutPromise]);
      const latencyMs = Date.now() - startedAt;
      const rawText = (response.text || '').trim();
      if (!rawText) {
        throw new AiProviderError(
          'The AI provider returned an empty response.',
          'PROVIDER_ERROR',
          502
        );
      }

      const um = response.usageMetadata;
      const usage = um
        ? {
            promptTokens: um.promptTokenCount,
            outputTokens: um.candidatesTokenCount,
            totalTokens: um.totalTokenCount,
          }
        : undefined;

      return {
        rawText,
        model: this.model,
        provider: this.name,
        latencyMs,
        usage,
      };
    } catch (err) {
      if (err instanceof AiProviderError) {
        throw err;
      }
      const message =
        err instanceof Error && err.message
          ? err.message
          : 'Unexpected AI provider error.';
      const safeMessage = message.replace(/AIza[0-9A-Za-z_-]{10,}/g, '[redacted]');
      throw new AiProviderError(
        `AI provider request failed: ${safeMessage}`,
        'PROVIDER_ERROR',
        502
      );
    } finally {
      if (timer) clearTimeout(timer);
    }
  }
}
