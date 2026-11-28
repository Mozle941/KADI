import { performance, monitorEventLoopDelay } from 'node:perf_hooks';
import { io as connect, type Socket } from 'socket.io-client';
import { createServer, type StreetServer } from '../../apps/server/src/server.js';
import { MemoryRoomStore } from '../../apps/server/src/memory-store.js';
import { InMemoryWallet } from '../../apps/server/src/wallet/index.js';
import { InMemoryUserStore } from '../../apps/server/src/users.js';
import type { AckResult, GameStatePayload, ServerEventPayloads } from '../../apps/server/src/types.js';
import { perfConfig } from './perf.config.js';

type Suit = 'H' | 'D' | 'S' | 'C';
type ServerEvents = {
  'game:state': (payload: GameStatePayload) => void;
  'game:over': (payload: ServerEventPayloads['game:over']) => void;
};
type ClientEvents = {
  'room:create': (payload: unknown, ack: (result: AckResult) => void) => void;
  'room:join': (payload: unknown, ack: (result: AckResult) => void) => void;
  'room:start': (ack: (result: AckResult) => void) => void;
  'game:play': (payload: unknown, ack: (result: AckResult) => void) => void;
  'game:draw': (ack: (result: AckResult) => void) => void;
  'game:kadi': (ack: (result: AckResult) => void) => void;
};
type Client = Socket<ServerEvents, ClientEvents>;
type Percentiles = { p50: number; p95: number; p99: number };
const suits: Suit[] = ['H', 'D', 'S', 'C'];
const ackSamples = new Map<string, number[]>();
const errorsByCode = new Map<string, number>();
const ruleCodes = new Set(['UNSPECIFIED_RULE', 'ILLEGAL_PLAY', 'NOT_YOUR_TURN', 'CARD_NOT_IN_HAND', 'MISSING_PARAM', 'FINISH_NOT_ALLOWED', 'DRAW_NOT_ALLOWED', 'KADI_WINDOW_CLOSED', 'TIMEOUT_NOT_DUE', 'GAME_FINISHED']);
let connectionFailures = 0;
let nonRuleErrors = 0;
let active = true;
let server: StreetServer | undefined;
const loopLag = monitorEventLoopDelay({ resolution: 10 });

function percentile(values: number[], fraction: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.ceil(fraction * sorted.length) - 1)] ?? 0;
}
function percentiles(values: number[]): Percentiles {
  return { p50: percentile(values, 0.5), p95: percentile(values, 0.95), p99: percentile(values, 0.99) };
}
function emitAck(event: string, emit: (callback: (result: AckResult) => void) => void): Promise<AckResult> {
  const started = performance.now();
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error(`${event} acknowledgement timed out`)), perfConfig.ackTimeoutMs);
    emit((result) => {
      clearTimeout(timeout);
      const list = ackSamples.get(event) ?? [];
      list.push(performance.now() - started);
      ackSamples.set(event, list);
      if (!result.ok) {
        const code = result.error.code;
        errorsByCode.set(code, (errorsByCode.get(code) ?? 0) + 1);
        if (!ruleCodes.has(code)) nonRuleErrors += 1;
      }
      resolve(result);
    });
  });
}
function requireSuccess(result: AckResult, action: string): void {
  if (!result.ok) throw new Error(`${action} rejected: ${result.error.code}`);
}
async function createClient(endpoint: string, userId: string): Promise<Client> {
  const client = connect(endpoint, { auth: { token: userId }, reconnection: false, transports: ['websocket'] }) as Client;
  await new Promise<void>((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error(`connect timed out for ${userId}`)), perfConfig.ackTimeoutMs);
    client.once('connect', () => { clearTimeout(timeout); resolve(); });
    client.once('connect_error', (error) => { clearTimeout(timeout); reject(error); });
  }).catch((error: unknown) => {
    connectionFailures += 1;
    client.disconnect();
    throw error;
  });
  return client;
}
function createItem(cardId: string, state: GameStatePayload): Record<string, unknown> | null {
  const ownCard = state.players.find((player) => player.hand.some((card) => card.id === cardId))?.hand.find((card) => card.id === cardId);
  if (!ownCard) return { cardId };
  if (ownCard.rank === 'A' && ownCard.suit === 'S') {
    if (state.requirement.kind === 'REQUEST') return null;
    const suit = suits[Math.floor(Math.random() * suits.length)] ?? 'H';
    const ranks = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
    const rank = ranks[Math.floor(Math.random() * ranks.length)] ?? 'A';
    return { cardId, request: { suit, rank } };
  }
  if (ownCard.rank === 'A' && state.pending?.kind !== 'DRAW') {
    if (state.requirement.kind === 'REQUEST') return { cardId, cancelPart: state.requirement.suit !== null ? 'SUIT' : 'RANK' };
    return { cardId, chosenSuit: suits[Math.floor(Math.random() * suits.length)] ?? 'H' };
  }
  return { cardId };
}
async function setupRoom(endpoint: string, roomIndex: number, clients: Client[], userIds: string[], store: MemoryRoomStore): Promise<void> {
  const host = clients[0];
  if (!host) throw new Error('room has no host');
  const created = await emitAck('room:create', (ack) => host.emit('room:create', { maxPlayers: 7, cardsPerPlayer: 3, drawCap: 10, buyIn: 200 }, ack));
  requireSuccess(created, 'room:create');
  if (!created.ok || !created.data || typeof created.data !== 'object' || !('code' in created.data) || typeof created.data.code !== 'string') throw new Error('room:create did not return a code');
  const code = created.data.code;
  for (const client of clients.slice(1)) {
    const joined = await emitAck('room:join', (ack) => client.emit('room:join', { code }, ack));
    requireSuccess(joined, 'room:join');
  }
  const states: Array<GameStatePayload | undefined> = Array.from({ length: 7 });
  let acting = false;
  let retryRequested = false;
  let completed = false;
  const beginGame = async (): Promise<void> => {
    if (!active) return;
    const started = await emitAck('room:start', (ack) => host.emit('room:start', ack));
    requireSuccess(started, 'room:start');
  };
  clients.forEach((client, index) => {
    client.on('game:state', (state) => {
      states[index] = state;
      if (acting) retryRequested = true;
      else void playIfTurn(index);
    });
    client.on('game:over', () => {
      if (completed) return;
      completed = true;
      if (active) setTimeout(() => { completed = false; void beginGame().catch(recordFatal); }, 5);
    });
  });
  async function playIfTurn(index: number): Promise<void> {
    if (!active || acting || completed) return;
    const state = states[index];
    if (!state || state.phase !== 'PLAYING' || state.current !== index) return;
    const self = state.players[state.current];
    if (!self || self.status !== 'ACTIVE' || self.hand.length === 0) return;
    acting = true;
    const socket = clients[index];
    const actualPlayer = state.players.find((player) => player.seat === state.current);
    if (!socket || !actualPlayer || state.players[state.current]?.hand.length === 0) { acting = false; return; }
    const privateState = state;
    if (!privateState) { acting = false; return; }
    const ownIds = privateState.players[state.current]?.hand.map((card) => card.id) ?? [];
    const legal = privateState.legalCardIds;
    const ownHand = privateState.players[state.current]?.hand ?? [];
    const finishCard = ownHand.length === 1 ? ownHand[0] : undefined;
    const userId = userIds[roomIndex * perfConfig.botsPerRoom + index];
    const roomRecord = userId ? await store.findByMember(userId) : null;
    const kadiCalled = Boolean(roomRecord?.game?.players.find((player) => player.id === userId)?.kadiCalled);
    let succeeded = false;
    try {
      if (finishCard && !['4', '5', '6', '7', '9', '10'].includes(finishCard.rank)) return;
      if (finishCard && !kadiCalled) return;
      let result: AckResult | null;
      if (legal.length === 0) {
        result = await emitAck('game:draw', (ack) => socket.emit('game:draw', ack));
      } else {
        const sendSingle = async (): Promise<AckResult | null> => {
          const candidates = [...legal];
          while (candidates.length > 0) {
            const chosen = candidates.splice(Math.floor(Math.random() * candidates.length), 1)[0] ?? ownIds[0] ?? '';
            const item = createItem(chosen, privateState);
            if (!item) continue;
            const attempt = await emitAck('game:play', (ack) => socket.emit('game:play', { items: [item] }, ack));
            if (!attempt.ok && attempt.error.code === 'UNSPECIFIED_RULE') continue;
            return attempt;
          }
          return null;
        };
        const allNormal = ownHand.length > 0 && ownHand.every((card) => ['4', '5', '6', '7', '9', '10'].includes(card.rank));
        if (allNormal && kadiCalled) {
          const rankOrder = ['4', '5', '6', '7', '9', '10'];
          const sorted = [...ownHand].sort((a, b) => suits.indexOf(a.suit as Suit) - suits.indexOf(b.suit as Suit) || rankOrder.indexOf(a.rank) - rankOrder.indexOf(b.rank));
          result = await emitAck('game:play', (ack) => socket.emit('game:play', { items: sorted.map((card) => ({ cardId: card.id })) }, ack));
          if (!result.ok) result = await sendSingle();
        } else result = await sendSingle();
      }
      if (result?.ok && active) {
        const updated = userId ? await store.findByMember(userId) : null;
        const afterCount = updated?.game?.players.find((player) => player.id === userId)?.hand.length ?? 99;
        if (updated?.phase === 'PLAYING' && afterCount <= 3) await emitAck('game:kadi', (ack) => socket.emit('game:kadi', ack));
      }
      if (!result || !result.ok) return;
      succeeded = true;
    } catch (error) { recordFatal(error); }
    finally {
      acting = false;
      if (succeeded && retryRequested) {
        retryRequested = false;
        for (let nextIndex = 0; nextIndex < clients.length; nextIndex += 1) {
          const latest = states[nextIndex];
          if (latest?.phase === 'PLAYING' && latest.current === nextIndex) {
            void playIfTurn(nextIndex);
            break;
          }
        }
      }
    }
  }
  await beginGame();
}
let fatalError: unknown;
function recordFatal(error: unknown): void {
  if (fatalError === undefined) fatalError = error;
  active = false;
}
async function main(): Promise<void> {
  const envDuration = process.env.LOAD_DURATION_MS;
  const durationMs = envDuration === undefined ? perfConfig.durationMs : Number(envDuration);
  if (!Number.isSafeInteger(durationMs) || durationMs <= 0) throw new Error('LOAD_DURATION_MS must be a positive integer');
  const users = new InMemoryUserStore();
  const wallet = new InMemoryWallet();
  const store = new MemoryRoomStore();
  const userIds = Array.from({ length: perfConfig.rooms * perfConfig.botsPerRoom }, (_, i) => `load-${i}`);
  for (const userId of userIds) {
    await users.upsertDisplayName(userId, userId);
    await wallet.grant({ userId, amount: 1_000_000, idempotencyKey: `load-grant-${userId}` });
  }
  server = createServer({
    auth: { verify: async (token) => ({ userId: token, displayName: token }) },
    store, wallet, userStore: users,
  });
  await server.listen(0, '127.0.0.1');
  const address = server.httpServer.address();
  if (!address || typeof address === 'string') throw new Error('server did not bind a TCP port');
  const endpoint = `http://127.0.0.1:${address.port}`;
  const rssStart = process.memoryUsage().rss;
  const startedAt = performance.now();
  loopLag.enable();
  const clients: Client[] = [];
  try {
    for (let roomIndex = 0; roomIndex < perfConfig.rooms; roomIndex += 1) {
      const roomClients: Client[] = [];
      for (let bot = 0; bot < perfConfig.botsPerRoom; bot += 1) {
        const userId = userIds[roomIndex * perfConfig.botsPerRoom + bot];
        if (!userId) throw new Error('missing bot id');
        const client = await createClient(endpoint, userId);
        clients.push(client);
        roomClients.push(client);
      }
      await setupRoom(endpoint, roomIndex, roomClients, userIds, store);
    }
    const rssMinuteOne = new Promise<number>((resolve) => setTimeout(() => resolve(process.memoryUsage().rss), Math.min(60_000, durationMs)));
    await new Promise<void>((resolve) => setTimeout(resolve, durationMs));
    active = false;
    const firstRss = await rssMinuteOne;
    const rssEnd = process.memoryUsage().rss;
    if (fatalError !== undefined) throw fatalError;
    const eventP95 = [...ackSamples.values()].flatMap((values) => values).length ? Math.max(...[...ackSamples.values()].map((values) => percentile(values, 0.95))) : 0;
    const growthPercent = firstRss > 0 ? ((rssEnd - firstRss) / firstRss) * 100 : 0;
    const report = {
      durationMs,
      rooms: perfConfig.rooms,
      bots: clients.length,
      connectionFailures,
      errorsByCode: Object.fromEntries(errorsByCode),
      nonRuleErrors,
      ackLatencyMsByEvent: Object.fromEntries([...ackSamples].map(([event, values]) => [event, percentiles(values)])),
      serverRssBytes: { start: rssStart, minute1: firstRss, end: rssEnd },
      rssGrowthMinute1ToEndPercent: Number(growthPercent.toFixed(2)),
      eventLoopLagP99Ms: Number((loopLag.percentile(99) / 1e6).toFixed(2)),
      overallAckP95Ms: Number(eventP95.toFixed(2)),
      thresholds: perfConfig,
    };
    console.log(JSON.stringify(report, null, 2));
    const failures: string[] = [];
    if (connectionFailures > perfConfig.connectionFailures) failures.push('connection failures');
    if (nonRuleErrors > perfConfig.nonRuleErrors) failures.push('non-rule errors');
    if (eventP95 >= perfConfig.loopbackP95Ms) failures.push('ack p95 latency');
    if (growthPercent >= perfConfig.rssGrowthPercent) failures.push('RSS growth');
    if (failures.length > 0) throw new Error(`Load thresholds failed: ${failures.join(', ')}`);
  } finally {
    active = false;
    loopLag.disable();
    for (const client of clients) client.disconnect();
    await server.close();
  }
}

void main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.stack : error);
  process.exitCode = 1;
});
