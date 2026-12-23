import crypto from 'node:crypto';
import { AiServerConfig } from './config';

export const AI_SESSION_COOKIE_NAME = 'revops_ai_session';

export interface AiSessionPayload {
  sid: string;
  iat: number; // unix seconds
  exp: number; // unix seconds
}

function getSigningKey(config: AiServerConfig): Buffer {
  const base = config.sessionSecret || config.accessToken;
  // Derive a dedicated signing key with domain separation so the raw access code is never used directly as the MAC key
  return crypto
    .createHmac('sha256', 'revops-blueprint-ai-session-v1')
    .update(base)
    .digest();
}

function toBase64Url(buf: Buffer | string): string {
  const b = typeof buf === 'string' ? Buffer.from(buf, 'utf8') : buf;
  return b.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function fromBase64Url(input: string): Buffer {
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
  const pad = normalized.length % 4 === 0 ? '' : '='.repeat(4 - (normalized.length % 4));
  return Buffer.from(normalized + pad, 'base64');
}

export function createSignedSessionToken(
  config: AiServerConfig,
  nowMs = Date.now()
): { token: string; payload: AiSessionPayload } {
  const iat = Math.floor(nowMs / 1000);
  const exp = iat + config.sessionTtlSeconds;
  const payload: AiSessionPayload = {
    sid: crypto.randomBytes(12).toString('hex'),
    iat,
    exp,
  };
  const encodedPayload = toBase64Url(JSON.stringify(payload));
  const sig = crypto
    .createHmac('sha256', getSigningKey(config))
    .update(encodedPayload)
    .digest();
  const token = `${encodedPayload}.${toBase64Url(sig)}`;
  return { token, payload };
}

export function verifySignedSessionToken(
  token: string | undefined,
  config: AiServerConfig,
  nowMs = Date.now()
): { valid: true; payload: AiSessionPayload } | { valid: false; reason: 'missing' | 'invalid' | 'expired' } {
  if (!token || !token.includes('.')) {
    return { valid: false, reason: 'missing' };
  }
  const parts = token.split('.');
  if (parts.length !== 2) {
    return { valid: false, reason: 'invalid' };
  }
  const [encodedPayload, encodedSig] = parts;
  if (!encodedPayload || !encodedSig) {
    return { valid: false, reason: 'invalid' };
  }

  let providedSig: Buffer;
  try {
    providedSig = fromBase64Url(encodedSig);
  } catch {
    return { valid: false, reason: 'invalid' };
  }

  const expectedSig = crypto
    .createHmac('sha256', getSigningKey(config))
    .update(encodedPayload)
    .digest();

  if (
    providedSig.length !== expectedSig.length ||
    !crypto.timingSafeEqual(providedSig, expectedSig)
  ) {
    return { valid: false, reason: 'invalid' };
  }

  try {
    const raw = fromBase64Url(encodedPayload).toString('utf8');
    const parsed = JSON.parse(raw) as Partial<AiSessionPayload>;
    if (
      typeof parsed.sid !== 'string' ||
      typeof parsed.iat !== 'number' ||
      typeof parsed.exp !== 'number'
    ) {
      return { valid: false, reason: 'invalid' };
    }
    const nowSec = Math.floor(nowMs / 1000);
    if (nowSec >= parsed.exp) {
      return { valid: false, reason: 'expired' };
    }
    return {
      valid: true,
      payload: { sid: parsed.sid, iat: parsed.iat, exp: parsed.exp },
    };
  } catch {
    return { valid: false, reason: 'invalid' };
  }
}

export function parseCookieHeader(
  cookieHeader: string | string[] | undefined
): Record<string, string> {
  const raw = Array.isArray(cookieHeader) ? cookieHeader.join('; ') : cookieHeader || '';
  const result: Record<string, string> = {};
  if (!raw) return result;
  for (const part of raw.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) result[key] = val;
  }
  return result;
}

export function extractSessionCookie(
  headers: Record<string, string | string[] | undefined>
): string | undefined {
  const cookies = parseCookieHeader(headers.cookie || headers.Cookie);
  return cookies[AI_SESSION_COOKIE_NAME];
}

export function buildSessionSetCookieHeader(
  token: string,
  config: AiServerConfig
): string {
  const parts = [
    `${AI_SESSION_COOKIE_NAME}=${token}`,
    'HttpOnly',
    'Path=/api/ai',
    'SameSite=Strict',
    `Max-Age=${config.sessionTtlSeconds}`,
  ];
  if (config.isProduction) {
    parts.push('Secure');
  }
  return parts.join('; ');
}

export function buildClearSessionCookieHeader(config: AiServerConfig): string {
  const parts = [
    `${AI_SESSION_COOKIE_NAME}=`,
    'HttpOnly',
    'Path=/api/ai',
    'SameSite=Strict',
    'Max-Age=0',
  ];
  if (config.isProduction) {
    parts.push('Secure');
  }
  return parts.join('; ');
}
