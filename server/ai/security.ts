import crypto from 'node:crypto';
import { z } from 'zod';
import { AiGenerateRequest } from '../../src/types/ai';
import { AiServerConfig } from './config';

export const MAX_REQUEST_BYTES = 32 * 1024; // 32 KB

export const aiGenerateRequestSchema = z.object({
  context: z.object({
    projectName: z.string().max(140).optional().default(''),
    industry: z.string().max(120).optional().default(''),
    businessModel: z.string().max(120).optional().default(''),
    profile: z.enum(['hubspot', 'salesforce', 'crm_agnostic', 'custom']).default('hubspot'),
    crmLicensingContext: z.string().max(240).optional().default(''),
    locationsOrUnits: z.string().max(120).optional().default(''),
    stateTag: z.enum(['current_state', 'future_state']).default('current_state'),
  }),
  description: z.string().trim().min(10, 'Please describe the business process in at least 10 characters.').max(12000),
});

export function verifyAccessToken(
  providedToken: string | undefined,
  config: AiServerConfig
): { ok: boolean; error?: string } {
  // In production, an access token MUST be configured so paid endpoints are never publicly open
  if (!config.accessToken) {
    if (config.isProduction) {
      return {
        ok: false,
        error: 'AI access control is not configured for production.',
      };
    }
    return { ok: true };
  }

  const candidate = (providedToken || '').trim();
  if (!candidate) {
    return {
      ok: false,
      error: 'Access code required to use AI Documentarian.',
    };
  }

  const expectedBuf = Buffer.from(config.accessToken, 'utf8');
  const providedBuf = Buffer.from(candidate, 'utf8');
  if (expectedBuf.length !== providedBuf.length) {
    return { ok: false, error: 'Invalid AI access code.' };
  }

  if (!crypto.timingSafeEqual(expectedBuf, providedBuf)) {
    return { ok: false, error: 'Invalid AI access code.' };
  }

  return { ok: true };
}

export function validateGenerateRequestBody(
  body: unknown
): { ok: true; data: AiGenerateRequest } | { ok: false; error: string } {
  const serializedSize = Buffer.byteLength(JSON.stringify(body ?? {}), 'utf8');
  if (serializedSize > MAX_REQUEST_BYTES) {
    return {
      ok: false,
      error: `Request payload too large (${serializedSize} bytes; maximum ${MAX_REQUEST_BYTES} bytes).`,
    };
  }

  const parsed = aiGenerateRequestSchema.safeParse(body);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    return {
      ok: false,
      error: `${first?.path.join('.') || 'request'}: ${first?.message || 'Invalid input'}`,
    };
  }

  return { ok: true, data: parsed.data };
}

export function extractClientIdentifier(
  headers: Record<string, string | string[] | undefined>,
  fallbackIp = 'local'
): string {
  const xff = headers['x-forwarded-for'];
  const rawIp = Array.isArray(xff) ? xff[0] : xff?.split(',')[0]?.trim();
  const ip = rawIp || fallbackIp;
  const token = headers['x-ai-access-token'];
  const tokenHash =
    typeof token === 'string' && token.trim()
      ? crypto.createHash('sha256').update(token.trim()).digest('hex').slice(0, 12)
      : 'anon';
  return `${ip}:${tokenHash}`;
}
