import { beforeEach, describe, expect, it } from 'vitest';
import { AiServerConfig, loadAiServerConfig } from '../../server/ai/config';
import { handleAiGenerate, handleAiStatus } from '../../server/ai/handlers';
import { AiProviderAdapter } from '../../server/ai/provider';
import { checkAiRateLimit, resetLocalDevRateLimiter } from '../../server/ai/rateLimit';
import { verifyAccessToken } from '../../server/ai/security';
import { AI_CONTRACT_VERSION, DEFAULT_AI_LIMITS } from '../types/ai';

function makeConfig(overrides: Partial<AiServerConfig> = {}): AiServerConfig {
  return {
    enabled: true,
    isProduction: false,
    geminiApiKey: 'test-key-placeholder',
    model: 'gemini-2.5-flash',
    accessToken: 'secret-passcode-123',
    rateLimitPerHour: 2,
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

describe('AI server security, fail-closed rate limiting & handler controls', () => {
  beforeEach(() => {
    resetLocalDevRateLimiter();
  });

  it('permits in-memory rate limiting in local dev and enforces the hourly cap', async () => {
    const cfg = makeConfig({ isProduction: false, rateLimitPerHour: 2 });
    const r1 = await checkAiRateLimit('127.0.0.1:dev', cfg);
    const r2 = await checkAiRateLimit('127.0.0.1:dev', cfg);
    const r3 = await checkAiRateLimit('127.0.0.1:dev', cfg);

    expect(r1.allowed).toBe(true);
    expect(r2.allowed).toBe(true);
    expect(r3.allowed).toBe(false);
    expect(r3.statusCode).toBe(429);
  });

  it('fails closed (503) in production when distributed rate limiter is unconfigured or unreachable', async () => {
    // Unconfigured in production
    const unconfiguredProd = makeConfig({
      isProduction: true,
      upstashRedisUrl: '',
      upstashRedisToken: '',
    });
    const r1 = await checkAiRateLimit('1.2.3.4:prod', unconfiguredProd);
    expect(r1.allowed).toBe(false);
    expect(r1.statusCode).toBe(503);

    // Configured in production, but Redis network call fails
    const unreachableProd = makeConfig({
      isProduction: true,
      upstashRedisUrl: 'https://redis.example.test',
      upstashRedisToken: 'token-123',
    });
    const failingFetch = (async () => {
      throw new Error('ECONNREFUSED');
    }) as unknown as typeof fetch;

    const r2 = await checkAiRateLimit('1.2.3.4:prod', unreachableProd, failingFetch);
    expect(r2.allowed).toBe(false);
    expect(r2.statusCode).toBe(503);
  });

  it('enforces distributed Redis rate limits when Redis responds normally', async () => {
    const prodCfg = makeConfig({
      isProduction: true,
      rateLimitPerHour: 2,
      upstashRedisUrl: 'https://redis.example.test',
      upstashRedisToken: 'token-123',
    });

    let counter = 0;
    const mockFetch = (async () => {
      counter += 1;
      return new Response(
        JSON.stringify([{ result: counter }, { result: 1 }, { result: 3500 }]),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }) as unknown as typeof fetch;

    const r1 = await checkAiRateLimit('1.2.3.4:prod', prodCfg, mockFetch);
    const r2 = await checkAiRateLimit('1.2.3.4:prod', prodCfg, mockFetch);
    const r3 = await checkAiRateLimit('1.2.3.4:prod', prodCfg, mockFetch);

    expect(r1.allowed).toBe(true);
    expect(r2.allowed).toBe(true);
    expect(r3.allowed).toBe(false);
    expect(r3.statusCode).toBe(429);
  });

  it('enforces access token verification in production and rejects wrong tokens', () => {
    const prodNoToken = makeConfig({ isProduction: true, accessToken: '' });
    expect(verifyAccessToken('anything', prodNoToken).ok).toBe(false);

    const cfg = makeConfig({ accessToken: 'correct-code' });
    expect(verifyAccessToken('', cfg).ok).toBe(false);
    expect(verifyAccessToken('wrong-code', cfg).ok).toBe(false);
    expect(verifyAccessToken('correct-code', cfg).ok).toBe(true);
  });

  it('reports unconfigured in status when production lacks Redis or access token', () => {
    const cfg = loadAiServerConfig({
      VERCEL: '1',
      AI_ENABLED: 'true',
      GEMINI_API_KEY: 'placeholder',
      AI_ACCESS_TOKEN: 'token',
    });
    const status = handleAiStatus(cfg);
    expect(status.status).toBe(200);
    expect(status.body.enabled).toBe(true);
    expect(status.body.configured).toBe(false);
    expect(status.body.reason).toMatch(/distributed rate limiting/i);
  });

  it('rejects unauthorized, oversized, and malformed provider output in handleAiGenerate', async () => {
    const cfg = makeConfig({ isProduction: false, rateLimitPerHour: 10 });
    const goodProvider: AiProviderAdapter = {
      name: 'mock',
      model: 'mock-model',
      async generateJson() {
        return { rawText: VALID_PROVIDER_RESPONSE, model: 'mock-model', provider: 'mock' };
      },
    };
    const badProvider: AiProviderAdapter = {
      name: 'mock',
      model: 'mock-model',
      async generateJson() {
        return { rawText: '{"truncated": true', model: 'mock-model', provider: 'mock' };
      },
    };

    const validBody = {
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

    // Unauthorized
    const unauth = await handleAiGenerate(
      { method: 'POST', headers: { 'x-ai-access-token': 'wrong' }, body: validBody },
      cfg,
      { provider: goodProvider }
    );
    expect(unauth.status).toBe(401);

    // Oversized (> 32 KB)
    const huge = await handleAiGenerate(
      {
        method: 'POST',
        headers: { 'x-ai-access-token': cfg.accessToken },
        body: { ...validBody, description: 'x'.repeat(35_000) },
      },
      cfg,
      { provider: goodProvider }
    );
    expect(huge.status).toBe(413);

    // Malformed provider output -> 502
    const invalidOut = await handleAiGenerate(
      {
        method: 'POST',
        headers: { 'x-ai-access-token': cfg.accessToken },
        body: validBody,
      },
      cfg,
      { provider: badProvider }
    );
    expect(invalidOut.status).toBe(502);

    // Valid request & valid provider -> 200
    const ok = await handleAiGenerate(
      {
        method: 'POST',
        headers: { 'x-ai-access-token': cfg.accessToken },
        body: validBody,
      },
      cfg,
      { provider: goodProvider }
    );
    expect(ok.status).toBe(200);
    expect('proposal' in ok.body && ok.body.proposal.rootDiagram.nodes.length).toBe(2);
  });
});
