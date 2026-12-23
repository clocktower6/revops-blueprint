import { beforeEach, describe, expect, it } from 'vitest';
import { AiServerConfig, loadAiServerConfig } from '../../server/ai/config';
import {
  handleAiGenerate,
  handleAiSession,
  handleAiStatus,
} from '../../server/ai/handlers';
import { AiProviderAdapter } from '../../server/ai/provider';
import {
  checkAiRateLimit,
  checkGlobalDailyCeiling,
  resetLocalDevRateLimiter,
} from '../../server/ai/rateLimit';
import {
  AI_SESSION_COOKIE_NAME,
  createSignedSessionToken,
  verifySignedSessionToken,
} from '../../server/ai/session';
import { verifyAccessToken } from '../../server/ai/security';
import { AI_CONTRACT_VERSION, DEFAULT_AI_LIMITS } from '../types/ai';

function makeConfig(overrides: Partial<AiServerConfig> = {}): AiServerConfig {
  return {
    enabled: true,
    killSwitch: false,
    isProduction: false,
    geminiApiKey: 'test-key-placeholder',
    model: 'gemini-2.5-flash',
    accessToken: 'secret-passcode-123',
    sessionSecret: 'test-session-signing-secret-xyz',
    sessionTtlSeconds: 600,
    rateLimitPerHour: 10,
    authMaxFailuresPer15m: 3,
    dailyGlobalLimit: 50,
    upstashRedisUrl: '',
    upstashRedisToken: '',
    limits: { ...DEFAULT_AI_LIMITS },
    ...overrides,
  };
}

const VALID_PROVIDER_RESPONSE = JSON.stringify({
  contractVersion: AI_CONTRACT_VERSION,
  summary: 'Simple inbound lead capture flow.',
  rootDiagram: {
    name: 'Lead Intake',
    description: 'Basic lead capture.',
    stateTag: 'current_state',
    containers: [],
    nodes: [
      {
        tempId: 'n1',
        name: 'Web Form',
        elementType: 'form',
        provenance: 'confirmed',
      },
      {
        tempId: 'n2',
        name: 'Contact',
        elementType: 'contact',
        provenance: 'confirmed',
      },
    ],
    edges: [
      {
        tempId: 'e1',
        sourceTempId: 'n1',
        targetTempId: 'n2',
        label: 'Creates',
        relationshipType: 'record_mutation',
        provenance: 'confirmed',
      },
    ],
  },
  subprocesses: [],
  confirmedRequirements: [],
  assumptions: [],
  openQuestions: [],
  subscriptionFlags: [],
});

const VALID_GENERATE_BODY = {
  context: {
    projectName: 'Test',
    industry: 'SaaS',
    businessModel: 'B2B',
    profile: 'hubspot',
    crmLicensingContext: '',
    locationsOrUnits: '',
    stateTag: 'current_state',
  },
  description: 'Website form creates HubSpot Contact records automatically.',
};

const GOOD_PROVIDER: AiProviderAdapter = {
  name: 'mock',
  model: 'mock-model',
  async generateJson() {
    return {
      rawText: VALID_PROVIDER_RESPONSE,
      model: 'mock-model',
      provider: 'mock',
      latencyMs: 420,
      usage: { promptTokens: 500, outputTokens: 250, totalTokens: 750 },
    };
  },
};

function makeStatefulRedisFetch(): typeof fetch {
  const store = new Map<string, number>();
  return (async (_url: string | URL | Request, init?: RequestInit) => {
    const commands = JSON.parse(String(init?.body || '[]')) as string[][];
    const results = commands.map((cmd) => {
      const [op, key] = cmd;
      if (op === 'INCR') {
        const next = (store.get(key) || 0) + 1;
        store.set(key, next);
        return { result: next };
      }
      if (op === 'GET') {
        return { result: store.has(key) ? String(store.get(key)) : null };
      }
      if (op === 'EXPIRE') {
        return { result: 1 };
      }
      if (op === 'TTL') {
        return { result: 3500 };
      }
      return { result: null };
    });
    return new Response(JSON.stringify(results), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }) as unknown as typeof fetch;
}

describe('AI server authentication, session cookies, rate limiting & usage ceilings', () => {
  beforeEach(() => {
    resetLocalDevRateLimiter();
  });

  it('exchanges a valid access code for a short-lived HttpOnly, Secure (in prod), SameSite=Strict cookie', async () => {
    const prodCfg = makeConfig({
      isProduction: true,
      upstashRedisUrl: 'https://redis.example.test',
      upstashRedisToken: 'token-123',
      sessionTtlSeconds: 1800,
    });
    const redisFetch = makeStatefulRedisFetch();

    const res = await handleAiSession(
      {
        method: 'POST',
        headers: { 'x-forwarded-for': '203.0.113.10' },
        body: { accessCode: prodCfg.accessToken },
      },
      prodCfg,
      { fetchImpl: redisFetch }
    );

    expect(res.status).toBe(200);
    const setCookie = res.headers?.['Set-Cookie'] || '';
    expect(setCookie).toContain(`${AI_SESSION_COOKIE_NAME}=`);
    expect(setCookie).toContain('HttpOnly');
    expect(setCookie).toContain('Secure');
    expect(setCookie).toContain('SameSite=Strict');
    expect(setCookie).toContain('Path=/api/ai');
    expect(setCookie).toContain('Max-Age=1800');
    // Must never leak the raw access code in the cookie value
    expect(setCookie).not.toContain(prodCfg.accessToken);

    // Status recognizes the cookie as authenticated
    const cookiePair = setCookie.split(';')[0];
    const status = handleAiStatus(prodCfg, { cookie: cookiePair });
    expect(status.body.authenticated).toBe(true);

    // DELETE clears the session cookie
    const logout = await handleAiSession(
      { method: 'DELETE', headers: { cookie: cookiePair } },
      prodCfg
    );
    expect(logout.status).toBe(200);
    expect(logout.headers?.['Set-Cookie']).toContain('Max-Age=0');
  });

  it('rate-limits unsuccessful access-code attempts and locks out after threshold', async () => {
    const cfg = makeConfig({ authMaxFailuresPer15m: 3 });

    const f1 = await handleAiSession(
      { method: 'POST', headers: { 'x-forwarded-for': '10.0.0.5' }, body: { accessCode: 'bad1' } },
      cfg
    );
    expect(f1.status).toBe(401);

    const f2 = await handleAiSession(
      { method: 'POST', headers: { 'x-forwarded-for': '10.0.0.5' }, body: { accessCode: 'bad2' } },
      cfg
    );
    expect(f2.status).toBe(401);

    // 3rd failure triggers lockout (429)
    const f3 = await handleAiSession(
      { method: 'POST', headers: { 'x-forwarded-for': '10.0.0.5' }, body: { accessCode: 'bad3' } },
      cfg
    );
    expect(f3.status).toBe(429);
    expect('code' in f3.body && f3.body.code).toBe('AUTH_RATE_LIMITED');

    // Even the correct code is blocked while locked out
    const blockedGood = await handleAiSession(
      {
        method: 'POST',
        headers: { 'x-forwarded-for': '10.0.0.5' },
        body: { accessCode: cfg.accessToken },
      },
      cfg
    );
    expect(blockedGood.status).toBe(429);
  });

  it('rejects unauthorized, tampered, and expired session cookies on /api/ai/generate', async () => {
    const cfg = makeConfig({ sessionTtlSeconds: 120 });
    const t0 = 1_700_000_000_000;
    const { token } = createSignedSessionToken(cfg, t0);

    // Missing cookie -> 401
    const noCookie = await handleAiGenerate(
      { method: 'POST', headers: {}, body: VALID_GENERATE_BODY },
      cfg,
      { provider: GOOD_PROVIDER, nowMs: t0 + 1000 }
    );
    expect(noCookie.status).toBe(401);

    // Tampered cookie -> 401
    const tampered = await handleAiGenerate(
      {
        method: 'POST',
        headers: { cookie: `${AI_SESSION_COOKIE_NAME}=${token}tampered` },
        body: VALID_GENERATE_BODY,
      },
      cfg,
      { provider: GOOD_PROVIDER, nowMs: t0 + 1000 }
    );
    expect(tampered.status).toBe(401);

    // Valid cookie before expiry -> 200
    const valid = await handleAiGenerate(
      {
        method: 'POST',
        headers: { cookie: `${AI_SESSION_COOKIE_NAME}=${token}` },
        body: VALID_GENERATE_BODY,
      },
      cfg,
      { provider: GOOD_PROVIDER, nowMs: t0 + 30_000 }
    );
    expect(valid.status).toBe(200);
    expect('meta' in valid.body && valid.body.meta.usage?.totalTokens).toBe(750);

    // Expired cookie -> 401 SESSION_EXPIRED + clears cookie
    const expiredCheck = verifySignedSessionToken(token, cfg, t0 + 125_000);
    expect(expiredCheck.valid).toBe(false);
    if (!expiredCheck.valid) expect(expiredCheck.reason).toBe('expired');

    const expired = await handleAiGenerate(
      {
        method: 'POST',
        headers: { cookie: `${AI_SESSION_COOKIE_NAME}=${token}` },
        body: VALID_GENERATE_BODY,
      },
      cfg,
      { provider: GOOD_PROVIDER, nowMs: t0 + 125_000 }
    );
    expect(expired.status).toBe(401);
    expect('code' in expired.body && expired.body.code).toBe('SESSION_EXPIRED');
    expect(expired.headers?.['Set-Cookie']).toContain('Max-Age=0');
  });

  it('permits in-memory rate limiting in local dev and fails closed (503) in production without Redis', async () => {
    const devCfg = makeConfig({ isProduction: false, rateLimitPerHour: 2 });
    expect((await checkAiRateLimit('127.0.0.1:dev', devCfg)).allowed).toBe(true);
    expect((await checkAiRateLimit('127.0.0.1:dev', devCfg)).allowed).toBe(true);
    const devOver = await checkAiRateLimit('127.0.0.1:dev', devCfg);
    expect(devOver.allowed).toBe(false);
    expect(devOver.statusCode).toBe(429);

    // Production without Redis -> fail closed 503
    const prodUnconfigured = makeConfig({
      isProduction: true,
      upstashRedisUrl: '',
      upstashRedisToken: '',
    });
    const r1 = await checkAiRateLimit('1.2.3.4:prod', prodUnconfigured);
    expect(r1.allowed).toBe(false);
    expect(r1.statusCode).toBe(503);

    // Production with unreachable Redis -> fail closed 503
    const prodUnreachable = makeConfig({
      isProduction: true,
      upstashRedisUrl: 'https://redis.example.test',
      upstashRedisToken: 'token-123',
    });
    const failingFetch = (async () => {
      throw new Error('ECONNREFUSED');
    }) as unknown as typeof fetch;
    const r2 = await checkAiRateLimit('1.2.3.4:prod', prodUnreachable, failingFetch);
    expect(r2.allowed).toBe(false);
    expect(r2.statusCode).toBe(503);
  });

  it('enforces configurable global daily AI usage ceiling across serverless instances', async () => {
    const prodCfg = makeConfig({
      isProduction: true,
      rateLimitPerHour: 20,
      dailyGlobalLimit: 2,
      upstashRedisUrl: 'https://redis.example.test',
      upstashRedisToken: 'token-123',
    });
    const sharedRedisFetch = makeStatefulRedisFetch();
    const { token: user1Token } = createSignedSessionToken(prodCfg);
    const { token: user2Token } = createSignedSessionToken(prodCfg);
    const { token: user3Token } = createSignedSessionToken(prodCfg);

    const g1 = await handleAiGenerate(
      {
        method: 'POST',
        headers: {
          'x-forwarded-for': '198.51.100.1',
          cookie: `${AI_SESSION_COOKIE_NAME}=${user1Token}`,
        },
        body: VALID_GENERATE_BODY,
      },
      prodCfg,
      { provider: GOOD_PROVIDER, fetchImpl: sharedRedisFetch }
    );
    expect(g1.status).toBe(200);

    const g2 = await handleAiGenerate(
      {
        method: 'POST',
        headers: {
          'x-forwarded-for': '198.51.100.2',
          cookie: `${AI_SESSION_COOKIE_NAME}=${user2Token}`,
        },
        body: VALID_GENERATE_BODY,
      },
      prodCfg,
      { provider: GOOD_PROVIDER, fetchImpl: sharedRedisFetch }
    );
    expect(g2.status).toBe(200);

    // 3rd request from a completely different client hits the global daily ceiling
    const g3 = await handleAiGenerate(
      {
        method: 'POST',
        headers: {
          'x-forwarded-for': '198.51.100.3',
          cookie: `${AI_SESSION_COOKIE_NAME}=${user3Token}`,
        },
        body: VALID_GENERATE_BODY,
      },
      prodCfg,
      { provider: GOOD_PROVIDER, fetchImpl: sharedRedisFetch }
    );
    expect(g3.status).toBe(429);
    expect('code' in g3.body && g3.body.code).toBe('DAILY_LIMIT_EXCEEDED');

    // Direct ceiling helper also fails closed (503) in production if Redis is down
    const failingFetch = (async () => {
      throw new Error('Redis down');
    }) as unknown as typeof fetch;
    const ceilingFail = await checkGlobalDailyCeiling(prodCfg, failingFetch);
    expect(ceilingFail.allowed).toBe(false);
    expect(ceilingFail.statusCode).toBe(503);
  });

  it('enforces server-side AI disable switch and emergency kill switch across all endpoints', async () => {
    const disabledCfg = loadAiServerConfig({
      AI_ENABLED: 'false',
      GEMINI_API_KEY: 'placeholder',
      AI_ACCESS_TOKEN: 'code',
    });
    expect(handleAiStatus(disabledCfg).body.enabled).toBe(false);
    const s1 = await handleAiSession(
      { method: 'POST', headers: {}, body: { accessCode: 'code' } },
      disabledCfg
    );
    expect(s1.status).toBe(503);
    expect('code' in s1.body && s1.body.code).toBe('AI_DISABLED');

    const killedCfg = loadAiServerConfig({
      AI_ENABLED: 'true',
      AI_KILL_SWITCH: 'true',
      GEMINI_API_KEY: 'placeholder',
      AI_ACCESS_TOKEN: 'code',
    });
    expect(handleAiStatus(killedCfg).body.enabled).toBe(false);
    const g1 = await handleAiGenerate(
      { method: 'POST', headers: {}, body: VALID_GENERATE_BODY },
      killedCfg,
      { provider: GOOD_PROVIDER }
    );
    expect(g1.status).toBe(503);
    expect('code' in g1.body && g1.body.code).toBe('AI_DISABLED');
  });

  it('rejects oversized payloads (413) and malformed provider output (502)', async () => {
    const cfg = makeConfig({ isProduction: false });
    const { token } = createSignedSessionToken(cfg);
    const cookieHeader = `${AI_SESSION_COOKIE_NAME}=${token}`;

    const badProvider: AiProviderAdapter = {
      name: 'mock',
      model: 'mock-model',
      async generateJson() {
        return { rawText: '{"truncated": true', model: 'mock-model', provider: 'mock' };
      },
    };

    const huge = await handleAiGenerate(
      {
        method: 'POST',
        headers: { cookie: cookieHeader },
        body: { ...VALID_GENERATE_BODY, description: 'x'.repeat(35_000) },
      },
      cfg,
      { provider: GOOD_PROVIDER }
    );
    expect(huge.status).toBe(413);

    const invalidOut = await handleAiGenerate(
      { method: 'POST', headers: { cookie: cookieHeader }, body: VALID_GENERATE_BODY },
      cfg,
      { provider: badProvider }
    );
    expect(invalidOut.status).toBe(502);

    // Direct access token helper checks
    const prodNoToken = makeConfig({ isProduction: true, accessToken: '' });
    expect(verifyAccessToken('anything', prodNoToken).ok).toBe(false);
  });
});
