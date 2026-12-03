import { createServer as createHttpServer, type Server as HttpServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { join } from 'node:path';
import { Pool } from 'pg';
import { io as connect, type Socket } from 'socket.io-client';
import { exportJWK, generateKeyPair, SignJWT, type JWK } from 'jose';
import { afterEach, expect } from 'vitest';
import { createServer, type Scheduler, type StreetServer } from '../../apps/server/src/server.js';
import { createJwtVerifier } from '../../apps/server/src/auth.js';
import { runMigrations } from '../../apps/server/src/config.js';
import { MemoryRoomStore } from '../../apps/server/src/memory-store.js';
import { InMemoryUserStore, PostgresUserStore } from '../../apps/server/src/users.js';
import { InMemoryWallet, PostgresWallet, type WalletService } from '../../apps/server/src/wallet/index.js';
import type { AckResult, GameStatePayload, PublicRoomState, RoomRecord, ServerEventPayloads, UserStore } from '../../apps/server/src/types.js';
import type { Card, PlayItem, Suit } from '@street/engine';

export type { GameStatePayload };
export type ServerEvents = {
  'room:state': (payload: PublicRoomState) => void;
  'game:state': (payload: GameStatePayload) => void;
  'game:events': (payload: ServerEventPayloads['game:events']) => void;
  'game:over': (payload: ServerEventPayloads['game:over']) => void;
  'wallet:balance': (payload: ServerEventPayloads['wallet:balance']) => void;
};
export type ClientEvents = {
  'room:create': (payload: unknown, ack: (result: AckResult) => void) => void;
  'room:join': (payload: unknown, ack: (result: AckResult) => void) => void;
  'room:leave': (ack: (result: AckResult) => void) => void;
  'room:start': (ack: (result: AckResult) => void) => void;
  'game:play': (payload: unknown, ack: (result: AckResult) => void) => void;
  'game:draw': (ack: (result: AckResult) => void) => void;
  'game:kadi': (ack: (result: AckResult) => void) => void;
  'game:sync': (ack: (result: AckResult) => void) => void;
  'wallet:get': (ack: (result: AckResult) => void) => void;
};
export type TestSocket = Socket<ServerEvents, ClientEvents>;
export type Scheduled = { id: number; fn: () => void; ms: number; cleared: boolean };
export class FakeScheduler implements Scheduler {
  private sequence = 0;
  readonly tasks = new Map<number, Scheduled>();
  setTimeout(fn: () => void, ms: number): unknown {
    const id = ++this.sequence;
    this.tasks.set(id, { id, fn, ms, cleared: false });
    return id;
  }
  clearTimeout(handle: unknown): void {
    if (typeof handle === 'number') {
      const task = this.tasks.get(handle);
      if (task) task.cleared = true;
    }
  }
  latest(): Scheduled {
    const task = [...this.tasks.values()].at(-1);
    if (!task) throw new Error('No scheduled timer');
    return task;
  }
  fire(id = this.latest().id): void {
    const task = this.tasks.get(id);
    if (!task || task.cleared) throw new Error('Timer is not active');
    task.fn();
  }
}
export function seedFromEnv(): number {
  const value = process.env.E2E_SEED;
  return value && Number.isSafeInteger(Number(value)) ? Number(value) : 48_213;
}
export function seededRandom(seed: number): () => number {
  let value = seed >>> 0;
  return () => {
    value = (value + 0x6D2B79F5) >>> 0;
    let mixed = value;
    mixed = Math.imul(mixed ^ (mixed >>> 15), mixed | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4_294_967_296;
  };
}
export function pick<T>(values: readonly T[], rng: () => number): T {
  const value = values[Math.floor(rng() * values.length)];
  if (value === undefined) throw new Error('Cannot choose from an empty list');
  return value;
}
export type E2EContext = {
  seed: number;
  rng: () => number;
  scheduler: FakeScheduler;
  now: () => number;
  advance(ms: number): void;
  server: StreetServer;
  endpoint: string;
  store: MemoryRoomStore;
  wallet: WalletService;
  userStore: UserStore;
  pgPool: Pool | null;
  sockets: TestSocket[];
  transcripts: Map<string, string[]>;
  unspecifiedRules: number;
  auditQueue: Promise<void>[];
  securityFailures: string[];
  processFailures: string[];
  gameOverCounts: Map<string, number>;
  cleanupProcessListeners(): void;
  tokens(userId: string, overrides?: { exp?: number; aud?: string }): Promise<string>;
  client(userId: string, options?: { exp?: number; aud?: string }): Promise<TestSocket>;
  ack(socket: TestSocket, emit: (cb: (result: AckResult) => void) => void): Promise<AckResult>;
  createRoom(host: TestSocket, maxPlayers: number, buyIn?: number): Promise<string>;
  join(socket: TestSocket, code: string): Promise<AckResult>;
  start(socket: TestSocket): Promise<AckResult>;
  record(userId: string): Promise<RoomRecord>;
  runBots(record: RoomRecord, maxActions?: number): Promise<void>;
};
const contexts: E2EContext[] = [];
const suits: Suit[] = ['H', 'D', 'S', 'C'];
export function aceParameters(card: Card, state: GameStatePayload, rng: () => number): Partial<PlayItem> | null {
  if (card.rank !== 'A') return {};
  if (card.suit === 'S') {
    const ownHand = state.players.find((player) => player.seat === state.current)?.hand ?? [];
    const requestable = ownHand.filter((held) => held.id !== card.id && ['4', '5', '6', '7', '9', '10'].includes(held.rank) && held.suit !== null);
    if (requestable.length === 0) return null;
    const requested = pick(requestable, rng)!;
    return { request: { suit: requested.suit!, rank: requested.rank } };
  }
  if (state.pending?.kind === 'DRAW') return {};
  if (state.requirement.kind === 'REQUEST') return { cancelPart: state.requirement.suit !== null ? 'SUIT' : 'RANK' };
  return { chosenSuit: pick(suits, rng) };
}
export async function setupE2E(options: { initialBalance?: number } = {}): Promise<E2EContext> {
  const seed = seedFromEnv();
  const runId = randomUUID();
  const rng = seededRandom(seed);
  const scheduler = new FakeScheduler();
  let currentTime = 1_000;
  const store = new MemoryRoomStore();
  const pgPool = process.env.TEST_DATABASE_URL ? new Pool({ connectionString: process.env.TEST_DATABASE_URL }) : null;
  let wallet: WalletService = new InMemoryWallet(options.initialBalance ?? 1_000);
  let userStore: UserStore = new InMemoryUserStore();
  if (pgPool) {
    await runMigrations(pgPool, join(process.cwd(), 'apps/server/migrations'));
    wallet = new PostgresWallet(pgPool, options.initialBalance ?? 1_000);
    userStore = new PostgresUserStore(pgPool);
  }
  const { publicKey, privateKey } = await generateKeyPair('RS256');
  const jwk = await exportJWK(publicKey);
  const jwks = createHttpServer((_request, response) => {
    response.writeHead(200, { 'content-type': 'application/json' });
    response.end(JSON.stringify({ keys: [{ ...jwk, kid: 'street-e2e-key', use: 'sig', alg: 'RS256' } satisfies JWK] }));
  });
  jwks.listen(0, '127.0.0.1');
  await once(jwks, 'listening');
  const jwksAddress = jwks.address();
  if (!jwksAddress || typeof jwksAddress === 'string') throw new Error('JWKS listener has no TCP address');
  const issuer = 'https://street-e2e.local';
  const audience = 'street-e2e-client';
  const server = createServer({
    auth: createJwtVerifier({ jwksUrl: new URL(`http://127.0.0.1:${jwksAddress.port}/jwks`), issuer, audience }),
    store, wallet, userStore, rng, now: () => currentTime, scheduler,
    idGenerator: (() => { let game = 0; return () => `e2e-${seed}-${runId}-${++game}`; })(),
  });
  await server.listen(0);
  const address = server.httpServer.address();
  if (!address || typeof address === 'string') throw new Error('Server listener has no TCP address');
  const sockets: TestSocket[] = [];
  const transcripts = new Map<string, string[]>();
  const auditQueue: Promise<void>[] = [];
  const securityFailures: string[] = [];
  const processFailures: string[] = [];
  const gameOverCounts = new Map<string, number>();
  const onUnhandledRejection = (reason: unknown): void => { processFailures.push(`unhandledRejection: ${String(reason)}`); };
  const onUncaughtException = (error: Error): void => { processFailures.push(`uncaughtException: ${error.message}`); };
  process.on('unhandledRejection', onUnhandledRejection);
  process.on('uncaughtException', onUncaughtException);
  const context: E2EContext = {
    seed, rng, scheduler, now: () => currentTime, advance: (ms) => { currentTime += ms; }, server,
    endpoint: `http://127.0.0.1:${address.port}`, store, wallet, userStore, pgPool, sockets, transcripts, unspecifiedRules: 0,
    auditQueue, securityFailures, processFailures, gameOverCounts,
    cleanupProcessListeners: () => {
      process.off('unhandledRejection', onUnhandledRejection);
      process.off('uncaughtException', onUncaughtException);
    },
    async tokens(userId, options = {}) {
      return new SignJWT({}).setProtectedHeader({ alg: 'RS256', kid: 'street-e2e-key' }).setIssuer(issuer)
        .setAudience(options.aud ?? audience).setSubject(userId).setIssuedAt(1_000)
        .setExpirationTime(options.exp ?? Math.floor(Date.now() / 1000) + 3_600).sign(privateKey);
    },
    async client(userId, options = {}) {
      await userStore.upsertDisplayName(userId, `User ${userId}`);
      const token = await context.tokens(userId, options);
      const socket = connect(context.endpoint, { auth: { token }, reconnection: false, transports: ['websocket'] }) as TestSocket;
      const transcript: string[] = [];
      socket.onAny((event, ...args) => {
        const encoded = JSON.stringify({ event, args });
        transcript.push(encoded);
        const audit = store.findByMember(userId).then((record) => {
          if (!record?.game) return;
          const hiddenCards = record.game.players.filter((player) => player.id !== userId).flatMap((player) => player.hand);
          for (const card of hiddenCards) {
            if (encoded.includes(JSON.stringify(card.id))) securityFailures.push(`seed=${seed} payload leaked ${card.id} to ${userId} on ${event}`);
          }
          if (event === 'game:state') {
            const payload = args[0] as GameStatePayload | undefined;
            const seat = record.game.players.find((player) => player.id === userId)?.seat;
            if (payload && seat !== undefined) {
              if (payload.legalCardIds.length > 0 && payload.current !== seat) securityFailures.push(`seed=${seed} non-current seat received legal cards: ${userId}`);
              if (payload.players.some((player) => player.seat !== seat && player.hand.length > 0)) securityFailures.push(`seed=${seed} game:state exposed another hand to ${userId}`);
            }
          }
        }).catch((error: unknown) => { securityFailures.push(`seed=${seed} payload audit failed: ${String(error)}`); });
        auditQueue.push(audit);
      });
      socket.on('game:over', () => gameOverCounts.set(userId, (gameOverCounts.get(userId) ?? 0) + 1));
      await new Promise<void>((resolve, reject) => {
        socket.once('connect', resolve);
        socket.once('connect_error', reject);
      });
      sockets.push(socket);
      if (socket.id) transcripts.set(socket.id, transcript);
      return socket;
    },
    ack(socket, emit) { return new Promise((resolve) => emit(resolve)); },
    async createRoom(host, maxPlayers, buyIn = 200) {
      const result = await context.ack(host, (cb) => host.emit('room:create', { maxPlayers, cardsPerPlayer: 3, drawCap: 10, buyIn }, cb));
      if (!result.ok || typeof result.data !== 'object' || result.data === null || !('code' in result.data) || typeof result.data.code !== 'string') throw new Error(`room:create failed ${JSON.stringify(result)}`);
      return result.data.code;
    },
    join(socket, code) { return context.ack(socket, (cb) => socket.emit('room:join', { code }, cb)); },
    start(socket) { return context.ack(socket, (cb) => socket.emit('room:start', cb)); },
    async record(userId) {
      const room = await store.findByMember(userId);
      if (!room) throw new Error(`No room for ${userId}`);
      return room;
    },
    async runBots(initial, maxActions = 2_000) {
      let actions = 0;
      while (initial.phase !== 'FINISHED' && actions < maxActions) {
        const room = await context.record(initial.game?.players[0]?.id ?? initial.members[0]!.userId);
        if (!room.game || room.phase !== 'PLAYING') break;
        const player = room.game.players[room.game.current]!;
        const actor = sockets.find((candidate) => candidate.connected && (candidate as Socket & { e2eUserId?: string }).e2eUserId === player.id);
        if (!actor) {
          currentTime = Math.max(currentTime, room.game.deadline);
          scheduler.fire();
          actions += 1;
          await new Promise((resolve) => setTimeout(resolve, 0));
          continue;
        }
        const update = await new Promise<GameStatePayload>((resolve, reject) => {
          const timer = setTimeout(() => reject(new Error('Timed out awaiting bot game:state')), 2_000);
          actor.once('game:state', (payload) => { clearTimeout(timer); resolve(payload); });
          actor.emit('game:sync', (result) => { if (!result.ok) { clearTimeout(timer); reject(new Error(`game:sync ${JSON.stringify(result)}`)); } });
        });
        let actionResult: AckResult | null;
        const legal = update.legalCardIds;
        const self = update.players.find((entry) => entry.seat === update.current);
        const ownHand = self?.hand ?? [];
        const handCount = self?.handCount ?? 0;
        const allNormal = ownHand.length > 0 && ownHand.every((card) => ['4', '5', '6', '7', '9', '10'].includes(card.rank));
        const kadiCalled = Boolean((room.game?.players.find((entry) => entry.id === player.id))?.kadiCalled);
        const sendSingle = async (): Promise<AckResult | null> => {
          if (legal.length === 0) {
            const drawn = await context.ack(actor, (cb) => actor.emit('game:draw', cb));
            if (!drawn.ok && drawn.error.code === 'UNSPECIFIED_RULE') context.unspecifiedRules += 1;
            return drawn;
          }
          const candidates = [...legal];
          while (candidates.length > 0) {
            const cardId = pick(candidates, rng);
            candidates.splice(candidates.indexOf(cardId), 1);
            const card = ownHand.find((entry) => entry.id === cardId);
            const params = card ? aceParameters(card, update, rng) : null;
            if (!card || params === null) continue;
            const result = await context.ack(actor, (cb) => actor.emit('game:play', { items: [{ cardId, ...params }] }, cb));
            if (!result.ok && result.error.code === 'UNSPECIFIED_RULE') { context.unspecifiedRules += 1; continue; }
            return result;
          }
          return null;
        };
        if (legal.length === 0) actionResult = await sendSingle();
        else if (allNormal && kadiCalled) {
          const rankOrder = ['4', '5', '6', '7', '9', '10'];
          const sorted = [...ownHand].sort((a, b) => suits.indexOf(a.suit!) - suits.indexOf(b.suit!) || rankOrder.indexOf(a.rank) - rankOrder.indexOf(b.rank));
          actionResult = await context.ack(actor, (cb) => actor.emit('game:play', { items: sorted.map((card) => ({ cardId: card.id })) }, cb));
          if (!actionResult.ok) {
            if (actionResult.error.code === 'UNSPECIFIED_RULE') context.unspecifiedRules += 1;
            actionResult = await sendSingle();
          }
        } else actionResult = await sendSingle();
        if (actionResult && !actionResult.ok && !['UNSPECIFIED_RULE', 'NOT_YOUR_TURN', 'FINISH_NOT_ALLOWED', 'DRAW_NOT_ALLOWED'].includes(actionResult.error.code)) throw new Error(`bot action failed seed=${seed}: ${JSON.stringify(actionResult)}`);
        if (actionResult && !actionResult.ok && actionResult.error.code === 'NOT_YOUR_TURN') {
          currentTime = Math.max(currentTime, update.deadline);
          scheduler.fire();
        }
        if (actionResult?.ok) {
          const afterPlay = await context.record(player.id);
          const afterCount = afterPlay.game?.players.find((entry) => entry.id === player.id)?.hand.length ?? 99;
          if (afterPlay.phase === 'PLAYING' && afterCount <= 3) {
          const kadi = await context.ack(actor, (cb) => actor.emit('game:kadi', cb));
          if (!kadi.ok && kadi.error.code === 'UNSPECIFIED_RULE') context.unspecifiedRules += 1;
          if (!kadi.ok && kadi.error.code !== 'UNSPECIFIED_RULE' && kadi.error.code !== 'KADI_WINDOW_CLOSED' && kadi.error.code !== 'GAME_FINISHED' && kadi.error.code !== 'NOT_YOUR_TURN') {
            throw new Error(`Kadi action failed seed=${seed}: ${JSON.stringify(kadi)}`);
          }
          }
        }
        if (!actionResult || !actionResult.ok) {
          currentTime = Math.max(currentTime, update.deadline);
          const timer = [...scheduler.tasks.values()].filter((task) => !task.cleared).at(-1);
          if (timer) scheduler.fire(timer.id);
        }
        actions += 1;
        initial = room;
        await new Promise((resolve) => setTimeout(resolve, 0));
      }
      expect((await context.record(initial.game?.players[0]?.id ?? initial.members[0]!.userId)).phase).toBe('FINISHED');
      expect(actions).toBeLessThanOrEqual(maxActions);
    },
  };
  (context as E2EContext & { jwks?: HttpServer }).jwks = jwks;
  contexts.push(context);
  return context;
}
export async function connectBot(context: E2EContext, userId: string): Promise<TestSocket> {
  const socket = await context.client(userId);
  Object.defineProperty(socket, 'e2eUserId', { value: userId });
  return socket;
}
export function trackFailureSeed(context: E2EContext): void {
  expect.addEqualityTesters([]);
  process.on('unhandledRejection', (reason) => console.error(`seed=${context.seed} unhandledRejection=${String(reason)}`));
}
export function gameOverCounter(context: E2EContext, socket: TestSocket): { count: () => number } {
  let count = 0;
  socket.on('game:over', () => { count += 1; });
  return { count: () => count };
}
export function assertHiddenPayloads(context: E2EContext, handByUser: Map<string, string[]>): void {
  for (const [socketId, transcript] of context.transcripts) {
    const ownUser = context.sockets.find((socket) => socket.id === socketId);
    const userId = (ownUser as (TestSocket & { e2eUserId?: string }) | undefined)?.e2eUserId;
    if (!userId) continue;
    const hiddenIds = [...handByUser.entries()].filter(([owner]) => owner !== userId).flatMap(([, ids]) => ids);
    const encoded = transcript.join('\n');
    for (const id of hiddenIds) expect(encoded, `seed=${context.seed} hidden card ${id} leaked to ${userId}`).not.toContain(`"${id}"`);
  }
}
export async function assertGameFinished(context: E2EContext, record: RoomRecord, before: Record<string, number>, userIds: string[]): Promise<void> {
  let settledRecord = record;
  for (let attempt = 0; attempt < 200 && settledRecord.settlement !== 'DONE'; attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, 5));
    settledRecord = await context.record(userIds[0]!);
  }
  expect(settledRecord.settlement, `seed=${context.seed} settlement complete`).toBe('DONE');
  const game = settledRecord.game;
  expect(game, `seed=${context.seed} missing game state`).not.toBeNull();
  expect(game!.phase, `seed=${context.seed} game did not finish`).toBe('FINISHED');
  expect(game!.winnerSeat, `seed=${context.seed} winner seat must exist`).not.toBeNull();
  expect(userIds).toContain(game!.players[game!.winnerSeat!]!.id);
  expect(settledRecord.pot).toBe(200 * userIds.length);
  const beforeTotal = userIds.reduce((total, userId) => total + before[userId]!, 0);
  const balances = await Promise.all(userIds.map((userId) => context.wallet.getBalance(userId)));
  for (const userId of userIds) {
    const expected = before[userId]! + (game!.players[game!.winnerSeat!]!.id === userId ? settledRecord.pot! - 200 : -200);
    expect(await context.wallet.getBalance(userId), `seed=${context.seed} balance for ${userId}`).toBe(expected);
  }
  expect(balances.reduce((total, balance) => total + balance, 0), `seed=${context.seed} coin conservation`).toBe(beforeTotal);
  if (context.pgPool && record.gameId) {
    for (const userId of userIds) {
      const row = await context.pgPool.query<{ ledger_sum: string; balance: string }>(
        'SELECT COALESCE((SELECT SUM(amount) FROM ledger_entries WHERE user_id = $1), 0)::text AS ledger_sum, balance::text AS balance FROM wallets WHERE user_id = $1', [userId],
      );
      expect(Number(row.rows[0]?.ledger_sum), `seed=${context.seed} ledger balance ${userId}`).toBe(Number(row.rows[0]?.balance));
    }
    const gameLedger = await context.pgPool.query<{ buy_in_debits: string; payout_credits: string }>(
      "SELECT COALESCE(SUM(-amount) FILTER (WHERE type = 'BUY_IN'), 0)::text AS buy_in_debits, COALESCE(SUM(amount) FILTER (WHERE type = 'PAYOUT'), 0)::text AS payout_credits FROM ledger_entries WHERE game_id = $1", [record.gameId],
    );
    expect(Number(gameLedger.rows[0]?.buy_in_debits), `seed=${context.seed} game ledger`).toBe(Number(gameLedger.rows[0]?.payout_credits));
  }
}
afterEach(async () => {
  for (const context of contexts.splice(0)) {
    try {
      console.info(`UNSPECIFIED_RULE x ${context.unspecifiedRules} seed=${context.seed}`);
      for (const socket of context.sockets) socket.disconnect();
      await context.server.close();
      await (context as E2EContext & { jwks?: HttpServer }).jwks?.close();
      await context.pgPool?.end();
      await Promise.all(context.auditQueue);
      expect(context.securityFailures, `seed=${context.seed} privacy/turn audits`).toEqual([]);
      expect(context.processFailures, `seed=${context.seed} process failures`).toEqual([]);
    } finally {
      context.cleanupProcessListeners();
    }
  }
});
