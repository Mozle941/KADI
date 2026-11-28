import { afterEach, describe, expect, it } from 'vitest';
import { createHttpApp } from '../src/http.js';
import { InMemoryUserStore } from '../src/users.js';
import { InMemoryWallet } from '../src/wallet/index.js';
import type { FastifyInstance } from 'fastify';

let app: FastifyInstance | null = null;
let clock = 10_000;
let activeRoomCode: string | null = null;
let readinessFails = false;
let readinessHangs = false;
let profiles = new InMemoryUserStore();
function createApp(): FastifyInstance {
  clock = 10_000;
  activeRoomCode = null;
  readinessFails = false;
  readinessHangs = false;
  profiles = new InMemoryUserStore();
  return createHttpApp({
    auth: { verify: async (token) => {
      if (token !== 'valid-token') throw new Error('private verifier detail');
      return { userId: 'http-user', displayName: null };
    } },
    userStore: profiles,
    wallet: new InMemoryWallet(),
    allowedOrigins: ['https://street.example'],
    now: () => clock,
    getActiveRoomCode: async () => activeRoomCode,
    readiness: {
      postgres: async () => {
        if (readinessHangs) await new Promise<void>(() => undefined);
        if (readinessFails) throw new Error('private database connection detail');
        return { rows: [{ '?column?': 1 }] };
      },
      redis: async () => {
        if (readinessFails) throw new Error('private Redis connection detail');
        return 'PONG';
      },
    },
  });
}
function bearer(token = 'valid-token'): { authorization: string } { return { authorization: `Bearer ${token}` }; }

afterEach(async () => {
  if (app) await app.close();
  app = null;
  activeRoomCode = null;
});

describe('profile HTTP API', () => {
  it('checks both dependencies for readiness but keeps health dependency-free', async () => {
    app = createApp();
    expect((await app.inject({ method: 'GET', url: '/health' })).json()).toEqual({ status: 'ok' });
    const ready = await app.inject({ method: 'GET', url: '/ready' });
    expect(ready.statusCode).toBe(200);
    expect(ready.json()).toEqual({ status: 'ready' });
    readinessFails = true;
    const unavailable = await app.inject({ method: 'GET', url: '/ready' });
    expect(unavailable.statusCode).toBe(503);
    expect(unavailable.json()).toEqual({ error: { code: 'NOT_READY', message: 'dependencies unavailable' } });
    expect(unavailable.body).not.toContain('private');
  });

  it('returns not-ready when a dependency probe exceeds its bounded timeout', async () => {
    app = createApp();
    readinessHangs = true;
    const startedAt = Date.now();
    const response = await app.inject({ method: 'GET', url: '/ready' });
    expect(response.statusCode).toBe(503);
    expect(Date.now() - startedAt).toBeLessThan(2_500);
  });

  it('serves health and denies missing, query-string, and invalid bearer tokens', async () => {
    app = createApp();
    expect((await app.inject({ method: 'GET', url: '/health' })).json()).toEqual({ status: 'ok' });
    const unknown = await app.inject({ method: 'GET', url: '/unknown' });
    expect(unknown.statusCode).toBe(500);
    expect(unknown.json()).toEqual({ error: { code: 'UNSPECIFIED_RULE', message: 'unspecified rule' } });
    expect((await app.inject({ method: 'GET', url: '/me' })).statusCode).toBe(401);
    expect((await app.inject({ method: 'GET', url: '/me?token=valid-token' })).json()).toMatchObject({ error: { code: 'UNAUTHENTICATED' } });
    const invalid = await app.inject({ method: 'GET', url: '/me', headers: bearer('invalid-secret-token') });
    expect(invalid.statusCode).toBe(401);
    expect(invalid.json()).toEqual({ error: { code: 'UNAUTHENTICATED', message: 'unauthenticated' } });
  });

  it('returns null profile fields, wallet balance, and active room code', async () => {
    app = createApp();
    const absent = await app.inject({ method: 'GET', url: '/me', headers: bearer() });
    expect(absent.json()).toEqual({ userId: 'http-user', displayName: null, balance: 1_000, activeRoomCode: null });
    await profiles.upsertDisplayName('http-user', 'Amina');
    activeRoomCode = 'ABCD23';
    const response = await app.inject({ method: 'GET', url: '/me', headers: bearer() });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ userId: 'http-user', displayName: 'Amina', balance: 1_000, activeRoomCode: 'ABCD23' });
  });

  it('patches a trimmed valid name and rejects invalid names or unknown fields', async () => {
    app = createApp();
    const valid = await app.inject({ method: 'PATCH', url: '/me', headers: bearer(), payload: { displayName: '  Amina  ' } });
    expect(valid.statusCode).toBe(200);
    expect(valid.json()).toEqual({ userId: 'http-user', displayName: 'Amina' });
    for (const displayName of [' ab ', 'a'.repeat(21), 'Amina!', '']) {
      const response = await app.inject({ method: 'PATCH', url: '/me', headers: bearer(), payload: { displayName } });
      expect(response.statusCode).toBe(400);
      expect(response.json()).toMatchObject({ error: { code: 'INVALID_PAYLOAD' } });
    }
    const unknown = await app.inject({ method: 'PATCH', url: '/me', headers: bearer(), payload: { displayName: 'Amina_K', admin: true } });
    expect(unknown.statusCode).toBe(400);
    expect(unknown.json()).toMatchObject({ error: { code: 'INVALID_PAYLOAD' } });
    const unicode = await app.inject({ method: 'PATCH', url: '/me', headers: bearer(), payload: { displayName: '李雷 2' } });
    expect(unicode.statusCode).toBe(200);
  });

  it('limits PATCH to ten requests per user and resets after sixty seconds', async () => {
    app = createApp();
    for (let index = 0; index < 10; index += 1) {
      expect((await app.inject({ method: 'PATCH', url: '/me', headers: bearer(), payload: { displayName: `User ${index}` } })).statusCode).toBe(200);
    }
    const limited = await app.inject({ method: 'PATCH', url: '/me', headers: bearer(), payload: { displayName: 'Amina' } });
    expect(limited.statusCode).toBe(429);
    expect(limited.json()).toMatchObject({ error: { code: 'RATE_LIMITED' } });
    clock += 60_001;
    expect((await app.inject({ method: 'PATCH', url: '/me', headers: bearer(), payload: { displayName: 'Amina' } })).statusCode).toBe(200);
  });

  it('allows only configured browser origins', async () => {
    app = createApp();
    const allowed = await app.inject({ method: 'OPTIONS', url: '/me', headers: { origin: 'https://street.example', 'access-control-request-method': 'GET' } });
    expect(allowed.headers['access-control-allow-origin']).toBe('https://street.example');
    const denied = await app.inject({ method: 'OPTIONS', url: '/me', headers: { origin: 'https://evil.example', 'access-control-request-method': 'GET' } });
    expect(denied.headers['access-control-allow-origin']).toBeUndefined();
  });
});
