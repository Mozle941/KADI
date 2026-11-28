import Fastify, { type FastifyError, type FastifyInstance, type FastifyRequest, type FastifyReply } from 'fastify';
import cors from '@fastify/cors';
import { z } from 'zod';
import type { AuthIdentity, AuthVerifier } from './types.js';
import type { UserStore } from './types.js';
import type { WalletService } from './wallet/index.js';

const displayNamePattern = /^[\p{L}\p{N} _-]{3,20}$/u;
const patchSchema = z.object({ displayName: z.string() }).strict();
type HttpOptions = {
  auth: AuthVerifier;
  userStore: UserStore;
  wallet: WalletService;
  allowedOrigins: string[];
  now?: () => number;
  getActiveRoomCode?: (userId: string) => Promise<string | null>;
  readiness?: { postgres: () => Promise<unknown>; redis: () => Promise<unknown> };
};

export function createHttpApp(options: HttpOptions): FastifyInstance {
  const app = Fastify({ logger: false });
  const now = options.now ?? Date.now;
  const identities = new WeakMap<FastifyRequest, AuthIdentity>();
  const patchTimes = new Map<string, number[]>();
  void app.register(cors, { origin: options.allowedOrigins.length ? options.allowedOrigins : false });
  app.setErrorHandler((error: FastifyError, _request, reply: FastifyReply) => {
    const status = error.statusCode === 400 ? 400 : 500;
    const code = status === 400 ? 'INVALID_PAYLOAD' : 'UNSPECIFIED_RULE';
    void reply.code(status).send({ error: { code, message: status === 400 ? 'invalid payload' : 'request failed' } });
  });
  app.setNotFoundHandler((_request, reply) => {
    void reply.code(500).send({ error: { code: 'UNSPECIFIED_RULE', message: 'unspecified rule' } });
  });

  const authenticate = async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
    const authorization = request.headers.authorization;
    const match = typeof authorization === 'string' ? /^Bearer ([^\s]+)$/.exec(authorization) : null;
    if (!match) {
      reply.code(401).send({ error: { code: 'UNAUTHENTICATED', message: 'unauthenticated' } });
      return;
    }
    try {
      const identity = await options.auth.verify(match[1]!);
      if (!identity.userId) throw new Error('UNAUTHENTICATED');
      identities.set(request, identity);
    } catch {
      reply.code(401).send({ error: { code: 'UNAUTHENTICATED', message: 'unauthenticated' } });
    }
  };

  app.get('/health', async () => ({ status: 'ok' }));
  app.get('/ready', async (_request, reply) => {
    const checks = options.readiness;
    if (!checks) return reply.code(503).send({ error: { code: 'NOT_READY', message: 'dependencies unavailable' } });
    let timeout: NodeJS.Timeout | undefined;
    try {
      await Promise.race([
        Promise.all([checks.postgres(), checks.redis()]),
        new Promise<never>((_resolve, reject) => {
          timeout = setTimeout(() => reject(new Error('readiness timeout')), 2_000);
        }),
      ]);
      return { status: 'ready' };
    } catch {
      return reply.code(503).send({ error: { code: 'NOT_READY', message: 'dependencies unavailable' } });
    } finally {
      if (timeout) clearTimeout(timeout);
    }
  });
  app.get('/me', { preHandler: authenticate }, async (request, reply) => {
    const identity = identities.get(request);
    if (!identity) return reply.code(401).send({ error: { code: 'UNAUTHENTICATED', message: 'unauthenticated' } });
    const profile = await options.userStore.get(identity.userId);
    let balance = 0;
    try { balance = await options.wallet.getBalance(identity.userId); } catch { balance = 0; }
    const activeRoomCode = await options.getActiveRoomCode?.(identity.userId) ?? null;
    return { userId: identity.userId, displayName: profile?.displayName ?? null, balance, activeRoomCode };
  });
  app.patch('/me', { preHandler: authenticate }, async (request, reply) => {
    const identity = identities.get(request);
    if (!identity) return reply.code(401).send({ error: { code: 'UNAUTHENTICATED', message: 'unauthenticated' } });
    const currentTime = now();
    const cutoff = currentTime - 60_000;
    const recent = (patchTimes.get(identity.userId) ?? []).filter((time) => time > cutoff);
    if (recent.length >= 10) {
      patchTimes.set(identity.userId, recent);
      return reply.code(429).send({ error: { code: 'RATE_LIMITED', message: 'rate limited' } });
    }
    recent.push(currentTime);
    patchTimes.set(identity.userId, recent);
    const parsed = patchSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: { code: 'INVALID_PAYLOAD', message: 'invalid payload' } });
    const displayName = parsed.data.displayName.trim();
    if (!displayNamePattern.test(displayName)) return reply.code(400).send({ error: { code: 'INVALID_PAYLOAD', message: 'invalid payload' } });
    const profile = await options.userStore.upsertDisplayName(identity.userId, displayName);
    return { userId: profile.userId, displayName: profile.displayName };
  });
  return app;
}
