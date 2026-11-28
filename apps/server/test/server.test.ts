import { afterEach, describe, expect, it, vi } from 'vitest';
import { io as connect, type Socket } from 'socket.io-client';
import type { GameState } from '@street/engine';
import { InMemoryWallet, type SettleResult } from '../src/wallet/index.js';
import { MemoryRoomStore } from '../src/memory-store.js';
import { InMemoryUserStore } from '../src/users.js';
import { createHttpApp } from '../src/http.js';
import type { FastifyInstance } from 'fastify';
import { createServer, type StreetServer } from '../src/server.js';
import type { AckResult, PublicRoomState, RoomRecord, ServerEventPayloads } from '../src/types.js';

type ServerEvents = {
  'room:state': (payload: PublicRoomState) => void;
  'room:sync:error': (payload: { message: string }) => void;
  'game:state': (payload: ServerEventPayloads['game:state']) => void;
  'game:events': (payload: ServerEventPayloads['game:events']) => void;
  'game:over': (payload: ServerEventPayloads['game:over']) => void;
  'wallet:balance': (payload: ServerEventPayloads['wallet:balance']) => void;
};
type ClientEvents = {
  'room:create': (payload: unknown, ack: (result: AckResult) => void) => void;
  'room:info': (payload: unknown, ack: (result: AckResult) => void) => void;
  'room:join': (payload: unknown, ack: (result: AckResult) => void) => void;
  'room:leave': (ack: (result: AckResult) => void) => void;
  'room:start': (ack: (result: AckResult) => void) => void;
  'game:play': (payload: unknown, ack: (result: AckResult) => void) => void;
  'game:draw': (ack: (result: AckResult) => void) => void;
  'game:kadi': (ack: (result: AckResult) => void) => void;
  'game:sync': (ack: (result: AckResult) => void) => void;
  'wallet:get': (ack: (result: AckResult) => void) => void;
};
type TestSocket = Socket<ServerEvents, ClientEvents>;
class FlakyWallet extends InMemoryWallet {
  failSettlement = true;
  override async settleGame(input: { gameId: string; winnerUserId: string }): Promise<SettleResult> {
    if (this.failSettlement) return { ok: false, error: { code: 'UNSPECIFIED_RULE' } };
    return super.settleGame(input);
  }
}
class FlakyRoomPointsWallet extends InMemoryWallet {
  failRoomPoints = false;
  override async getRoomPoints(roomId: string): Promise<Record<string, number>> {
    if (this.failRoomPoints) throw new Error('room points unavailable');
    return super.getRoomPoints(roomId);
  }
}
class FlakyDisconnectStore extends MemoryRoomStore {
  failDisconnect = false;
  override async update(roomId: string, fn: (record: RoomRecord) => RoomRecord): Promise<RoomRecord> {
    if (this.failDisconnect) {
      const current = await this.get(roomId);
      if (current && fn(current).members.some((member, index) => current.members[index]?.connected && !member.connected)) {
        throw new Error('disconnect update unavailable');
      }
    }
    return super.update(roomId, fn);
  }
}
class FakeScheduler {
  private nextId = 0;
  readonly tasks = new Map<number, { fn: () => void; ms: number; cleared: boolean }>();
  setTimeout(fn: () => void, ms: number): unknown {
    const id = ++this.nextId;
    this.tasks.set(id, { fn, ms, cleared: false });
    return id;
  }
  clearTimeout(handle: unknown): void {
    if (typeof handle !== 'number') return;
    const task = this.tasks.get(handle);
    if (task) task.cleared = true;
  }
  latest(): { id: number; fn: () => void; ms: number; cleared: boolean } {
    const entry = [...this.tasks.entries()].at(-1);
    if (!entry) throw new Error('No scheduled task');
    return { id: entry[0], ...entry[1] };
  }
  fire(id: number, includeCleared = false): void {
    const task = this.tasks.get(id);
    if (!task || (task.cleared && !includeCleared)) throw new Error('Task is not active');
    task.fn();
  }
}

const sockets: TestSocket[] = [];
let server: StreetServer | null = null;
let store: MemoryRoomStore | null = null;
let wallet: InMemoryWallet | null = null;
let userStore: InMemoryUserStore | null = null;
let endpoint = '';
let httpApp: FastifyInstance | null = null;
let currentTime = 1_000;
let nextGameId = 0;
const emitted = new Map<string, string[]>();

function socketId(socket: TestSocket): string {
  if (!socket.id) throw new Error('Socket is not connected');
  return socket.id;
}
function listenOnce<T>(socket: TestSocket, event: keyof ServerEvents, timeoutMs = 1500): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { socket.off(event, listener); reject(new Error(`Timed out waiting for ${String(event)}`)); }, timeoutMs);
    const listener = (payload: unknown): void => { clearTimeout(timer); resolve(payload as T); };
    socket.once(event, listener);
  });
}
function listenUntil<T>(socket: TestSocket, event: keyof ServerEvents, predicate: (value: T) => boolean, timeoutMs = 1500): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { socket.off(event, listener); reject(new Error(`Timed out waiting for ${String(event)}`)); }, timeoutMs);
    const listener = (payload: unknown): void => {
      const value = payload as T;
      if (!predicate(value)) return;
      clearTimeout(timer);
      socket.off(event, listener);
      resolve(value);
    };
    socket.on(event, listener);
  });
}
function ack(socket: TestSocket, emit: (callback: (result: AckResult) => void) => void): Promise<AckResult> {
  return new Promise((resolve) => emit((result) => {
    emitted.get(socketId(socket))?.push(JSON.stringify({ acknowledgement: result }));
    resolve(result);
  }));
}
async function openServer(rng: () => number = () => 0, injectedWallet = new InMemoryWallet(), scheduler?: FakeScheduler, injectedStore = new MemoryRoomStore()): Promise<void> {
  store = injectedStore;
  wallet = injectedWallet;
  userStore = new InMemoryUserStore();
  currentTime = 1_000;
  nextGameId = 0;
  server = createServer({
    auth: { verify: async (token) => {
      if (token.startsWith('invalid')) throw new Error('invalid token');
      return { userId: token, displayName: null };
    } },
    store,
    wallet,
    userStore,
    rng,
    now: () => currentTime,
    ...(scheduler ? { scheduler } : {}),
    idGenerator: () => `game-test-${++nextGameId}`,
  });
  await server.listen(0);
  const address = server.httpServer.address();
  if (!address || typeof address === 'string') throw new Error('Missing server address');
  endpoint = `http://127.0.0.1:${address.port}`;
}
async function client(token: string, withProfile = true): Promise<TestSocket> {
  if (withProfile && token) await userStore!.upsertDisplayName(token, `User ${token}`);
  const socket = connect(endpoint, { auth: token ? { token } : {}, reconnection: false, transports: ['websocket'] }) as unknown as TestSocket;
  const payloads: string[] = [];
  socket.onAny((event, ...args) => payloads.push(JSON.stringify({ event, args })));
  const pending = new Promise<void>((resolve, reject) => {
    socket.once('connect', resolve);
    socket.once('connect_error', reject);
  });
  try { await pending; } catch (error) { socket.disconnect(); throw error; }
  sockets.push(socket);
  emitted.set(socketId(socket), payloads);
  return socket;
}
function resultCode(result: AckResult): string | null { return result.ok ? null : result.error.code; }
async function createRoom(host: TestSocket, overrides: Record<string, unknown> = {}): Promise<string> {
  const result = await ack(host, (callback) => host.emit('room:create', { maxPlayers: 3, cardsPerPlayer: 3, drawCap: 5, buyIn: 200, ...overrides }, callback));
  if (!result.ok || !result.data || typeof result.data !== 'object' || !('code' in result.data) || typeof result.data.code !== 'string') throw new Error(`Room creation failed: ${JSON.stringify(result)}`);
  return result.data.code;
}
async function join(socket: TestSocket, code: string): Promise<AckResult> {
  return ack(socket, (callback) => socket.emit('room:join', { code }, callback));
}
async function recordFor(userId: string): Promise<RoomRecord> {
  const result = await store!.findByMember(userId);
  if (!result) throw new Error(`No room for ${userId}`);
  return result;
}
async function setDrawOnlyState(room: RoomRecord): Promise<RoomRecord> {
  const game = room.game;
  if (!game) throw new Error('Expected active game');
  const top = game.discard.at(-1)!;
  const allCards = [...game.players.flatMap((player) => player.hand), ...game.drawPile];
  const nonplayable = allCards.filter((card) => card.rank !== 'A' && card.rank !== 'JOKER' && card.suit !== top.suit && card.rank !== top.rank);
  if (nonplayable.length < 2) throw new Error('Could not construct draw-only hand');
  const hand = nonplayable.slice(0, 2);
  const handIds = new Set(hand.map((card) => card.id));
  const players = game.players.map((player) => player.seat === game.current ? { ...player, hand } : { ...player, hand: [] });
  const drawPile = allCards.filter((card) => !handIds.has(card.id));
  const changed: GameState = { ...game, players, drawPile };
  await store!.update(room.roomId, (record) => ({ ...record, game: changed, version: record.version + 1 }));
  return (await store!.get(room.roomId))!;
}
async function setPlayableState(room: RoomRecord): Promise<{ state: RoomRecord; cardId: string }> {
  const game = room.game;
  if (!game) throw new Error('Expected active game');
  const top = game.discard.at(-1)!;
  const pool = [...game.players.flatMap((player) => player.hand), ...game.drawPile];
  const candidate = pool.find((card) => ['4', '5', '6', '7', '9', '10'].includes(card.rank) && (card.rank === top.rank || card.suit === top.suit));
  const spare = pool.find((card) => card.id !== candidate?.id);
  if (!candidate || !spare) throw new Error('Could not construct playable hand');
  const chosen = new Set([candidate.id, spare.id]);
  const players = game.players.map((player) => player.seat === game.current ? { ...player, hand: [candidate, spare] } : { ...player, hand: player.hand.filter((card) => !chosen.has(card.id)) });
  const heldIds = new Set(players.flatMap((player) => player.hand.map((card) => card.id)));
  const drawPile = pool.filter((card) => !heldIds.has(card.id));
  const nextGame: GameState = { ...game, players, drawPile };
  const updated = await store!.update(room.roomId, (record) => ({ ...record, game: nextGame, version: record.version + 1 }));
  return { state: updated, cardId: candidate.id };
}
async function setupRoom(count = 3): Promise<{ members: TestSocket[]; code: string }> {
  const members = await Promise.all(Array.from({ length: count }, (_, index) => client(`user${index + 1}`)));
  const code = await createRoom(members[0]!);
  for (const member of members.slice(1)) expect((await join(member!, code)).ok).toBe(true);
  return { members, code };
}
async function settle(): Promise<void> { await new Promise((resolve) => setTimeout(resolve, 20)); }

afterEach(async () => {
  for (const socket of sockets.splice(0)) socket.disconnect();
  if (httpApp) await httpApp.close();
  httpApp = null;
  if (server) await server.close();
  server = null;
  store = null;
  wallet = null;
  userStore = null;
  emitted.clear();


});

describe('Socket.IO server', () => {
  it('serializes occupied lobby seats in join order', async () => {
    await openServer();
    const host = await client('host');
    const guest = await client('guest');
    const code = await createRoom(host);
    const hostUpdate = listenOnce<PublicRoomState>(host, 'room:state');
    const guestUpdate = listenOnce<PublicRoomState>(guest, 'room:state');
    expect((await join(guest, code)).ok).toBe(true);
    const [hostState, guestState] = await Promise.all([hostUpdate, guestUpdate]);
    expect(hostState.members.map((member) => member.seat)).toEqual([0, 1]);
    expect(guestState.members.map((member) => member.seat)).toEqual([0, 1]);
  });

  it('surfaces reconnect state restoration failure to the client', async () => {
    const injectedWallet = new FlakyRoomPointsWallet();
    await openServer(() => 0, injectedWallet);
    const host = await client('host');
    await createRoom(host);
    host.disconnect();
    await settle();
    injectedWallet.failRoomPoints = true;
    const reconnect = await client('host');
    await settle();
    const transcript = emitted.get(socketId(reconnect))!.join('\n');
    expect(transcript).toContain('room:sync:error');
    expect(transcript).toContain('Room state could not be restored. Reconnect to retry.');
  });

  it('logs a failed disconnect connection-state update instead of leaving a rejected promise', async () => {
    const injectedStore = new FlakyDisconnectStore();
    await openServer(() => 0, new InMemoryWallet(), undefined, injectedStore);
    const host = await client('host');
    await createRoom(host);
    injectedStore.failDisconnect = true;
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    host.disconnect();
    await settle();
    expect(errorSpy).toHaveBeenCalledWith('Unable to update connection state after disconnect', expect.any(Error));
    errorSpy.mockRestore();
  });

  it('rejects missing and invalid handshake tokens', async () => {
    await openServer();
    await expect(client('')).rejects.toMatchObject({ message: 'UNAUTHENTICATED' });
    await expect(client('invalid-token')).rejects.toMatchObject({ message: 'UNAUTHENTICATED' });
  });

  it('validates room config, public info, membership limits and host start rules', async () => {
    await openServer();
    const host = await client('host');
    const other = await client('other');
    expect(resultCode(await ack(host, (callback) => host.emit('room:create', { maxPlayers: 8, cardsPerPlayer: 3, drawCap: 5, buyIn: 200 }, callback)))).toBe('INVALID_PAYLOAD');
    expect(resultCode(await ack(host, (callback) => host.emit('room:create', { maxPlayers: 3, cardsPerPlayer: 3, drawCap: 3, buyIn: 200 }, callback)))).toBe('INVALID_PAYLOAD');
    expect(resultCode(await ack(host, (callback) => host.emit('room:create', { maxPlayers: 3, cardsPerPlayer: 3, drawCap: 5, buyIn: 200, extra: true }, callback)))).toBe('INVALID_PAYLOAD');
    expect(resultCode(await ack(host, (callback) => host.emit('room:create', { maxPlayers: 3, cardsPerPlayer: 3, drawCap: 5, buyIn: 10_001 }, callback)))).toBe('INVALID_PAYLOAD');
    const code = await createRoom(host);
    expect(resultCode(await ack(other, (callback) => other.emit('room:start', callback)))).toBe('NOT_IN_ROOM');
    const info = await ack(other, (callback) => other.emit('room:info', { code }, callback));
    expect(info).toEqual({ ok: true, data: { code, config: { maxPlayers: 3, cardsPerPlayer: 3, drawCap: 5, buyIn: 200 }, memberCount: 1 } });
    expect(JSON.stringify(info)).not.toContain('user1');
    expect(resultCode(await ack(host, (callback) => host.emit('room:start', callback)))).toBe('NOT_ENOUGH_PLAYERS');
    expect((await join(other, code)).ok).toBe(true);
    expect(resultCode(await join(other, code))).toBe('ALREADY_IN_ROOM');
    const third = await client('third');
    expect((await join(third, code)).ok).toBe(true);
    const fourth = await client('fourth');
    expect(resultCode(await join(fourth, code))).toBe('ROOM_FULL');
    expect(resultCode(await ack(other, (callback) => other.emit('room:start', callback)))).toBe('NOT_HOST');
    expect((await ack(host, (callback) => host.emit('room:start', callback))).ok).toBe(true);
    const late = await client('late');
    expect(resultCode(await join(late, code))).toBe('GAME_ALREADY_STARTED');
    expect(resultCode(await ack(host, (callback) => host.emit('game:play', { items: [{ cardId: 'x', unknown: true }] }, callback)))).toBe('INVALID_PAYLOAD');
  });

  it('blocks escrow atomically when any member cannot afford the buy-in', async () => {
    await openServer(() => 0, new InMemoryWallet(0));
    const { members } = await setupRoom(3);
    await wallet!.grant({ userId: 'user1', amount: 1_000, idempotencyKey: 'fund-user1' });
    const before = await recordFor('user1');
    const result = await ack(members[0]!, (callback) => members[0]!.emit('room:start', callback));
    expect(result).toMatchObject({ ok: false, error: { code: 'INSUFFICIENT_FUNDS', userIds: ['user2', 'user3'] } });
    const after = await store!.get(before.roomId);
    expect(after).toEqual(before);
    expect(await wallet!.getBalance('user1')).toBe(1_000);
    expect(await wallet!.getBalance('user2')).toBe(0);
    expect(await wallet!.getBalance('user3')).toBe(0);
  });

  it('starts with 1,000 coins and emits only each recipient’s post-escrow balance', async () => {
    await openServer();
    const { members } = await setupRoom(3);
    await wallet!.grant({ userId: 'user2', amount: 111, idempotencyKey: 'fund-user2' });
    expect(await ack(members[0]!, (callback) => members[0]!.emit('wallet:get', callback))).toEqual({ ok: true, data: { balance: 1_000 } });
    expect(await ack(members[1]!, (callback) => members[1]!.emit('wallet:get', callback))).toEqual({ ok: true, data: { balance: 1_111 } });
    const updates = members.map((member) => listenOnce<ServerEventPayloads['wallet:balance']>(member, 'wallet:balance'));
    expect((await ack(members[0]!, (callback) => members[0]!.emit('room:start', callback))).ok).toBe(true);
    expect(await Promise.all(updates)).toEqual([{ balance: 800 }, { balance: 911 }, { balance: 800 }]);
    for (const [index, member] of members.entries()) {
      const payloads = emitted.get(socketId(member))!.map((payload) => JSON.parse(payload) as { event?: string; args?: Array<{ balance?: number }> });
      const balanceEvents = payloads.filter((payload) => payload.event === 'wallet:balance');
      expect(balanceEvents).toEqual([{ event: 'wallet:balance', args: [{ balance: [800, 911, 800][index] }] }]);
    }
  });

  it('scans every emitted payload for other hands and draw-pile card IDs', async () => {
    await openServer();
    const { members } = await setupRoom(3);
    const updates = members.map((member) => listenOnce<ServerEventPayloads['game:state']>(member, 'game:state'));
    expect((await ack(members[0]!, (callback) => members[0]!.emit('room:start', callback))).ok).toBe(true);
    const views = await Promise.all(updates);
    const game = (await recordFor('user1')).game!;
    for (const recipient of members) {
      const seat = game.players.find((player) => player.id === `user${members.indexOf(recipient) + 1}`)!.seat;
      const hiddenIds = [
        ...game.players.filter((player) => player.seat !== seat).flatMap((player) => player.hand.map((card) => card.id)),
        ...game.drawPile.map((card) => card.id),
      ];
      const transcript = emitted.get(socketId(recipient))!.join('\n');
      for (const cardId of hiddenIds) expect(transcript).not.toContain(JSON.stringify(cardId));
      expect(views[members.indexOf(recipient)]!.players.find((player) => player.seat === seat)!.hand).toHaveLength(3);
      if (seat !== game.current) expect(views[members.indexOf(recipient)]!.legalCardIds).toEqual([]);
    }
  });

  it('acks engine errors only to the caller and does not persist or emit state', async () => {
    await openServer();
    const { members } = await setupRoom(3);
    expect((await ack(members[0]!, (callback) => members[0]!.emit('room:start', callback))).ok).toBe(true);
    const room = await recordFor('user1');
    const wrongSocket = members.find((_, index) => `user${index + 1}` !== room.game!.players[room.game!.current]!.id)!;
    await settle();
    const before = new Map(members.map((member) => [socketId(member), emitted.get(socketId(member))!.length]));
    const version = room.version;
    expect(resultCode(await ack(wrongSocket, (callback) => wrongSocket.emit('game:draw', callback)))).toBe('NOT_YOUR_TURN');
    await settle();
    expect((await store!.get(room.roomId))!.version).toBe(version);
    for (const member of members) if (member !== wrongSocket) expect(emitted.get(socketId(member))!.length).toBe(before.get(socketId(member)));
  });

  it('routes PLAY, DRAW, and KADI to the engine using the authenticated seat', async () => {
    await openServer();
    const { members } = await setupRoom(3);
    await ack(members[0]!, (callback) => members[0]!.emit('room:start', callback));
    const initial = await recordFor('user1');
    const { state: ready, cardId } = await setPlayableState(initial);
    const seat = ready.game!.current;
    const playerId = ready.game!.players[seat]!.id;
    const playerSocket = members.find((_, index) => `user${index + 1}` === playerId)!;
    const playedEvents = members.map((member) => listenOnce<ServerEventPayloads['game:events']>(member, 'game:events'));
    expect(await ack(playerSocket, (callback) => playerSocket.emit('game:play', { items: [{ cardId }] }, callback))).toEqual({ ok: true });
    await Promise.all(playedEvents);
    expect((await store!.get(initial.roomId))!.game!.discard.at(-1)?.id).toBe(cardId);

    const drawReady = await setDrawOnlyState((await store!.get(initial.roomId))!);
    const drawSeat = drawReady.game!.current;
    const drawUser = drawReady.game!.players[drawSeat]!.id;
    const drawSocket = members.find((_, index) => `user${index + 1}` === drawUser)!;
    const oldHandSize = drawReady.game!.players[drawSeat]!.hand.length;
    const drawnEvents = members.map((member) => listenOnce<ServerEventPayloads['game:events']>(member, 'game:events'));
    expect((await ack(drawSocket, (callback) => drawSocket.emit('game:draw', callback))).ok).toBe(true);
    await Promise.all(drawnEvents);
    expect((await store!.get(initial.roomId))!.game!.players[drawSeat]!.hand.length).toBe(oldHandSize + 1);

    const afterDraw = (await store!.get(initial.roomId))!;
    const currentSeat = afterDraw.game!.current;
    const callerSeat = (currentSeat + 1) % afterDraw.game!.players.length;
    await store!.update(initial.roomId, (record) => ({ ...record, game: { ...record.game!, kadiWindow: { callerSeat, nextSeat: currentSeat } }, version: record.version + 1 }));
    const caller = afterDraw.game!.players[callerSeat]!.id;
    const kadiSocket = members.find((_, index) => `user${index + 1}` === caller)!;
    const calledEvent = listenOnce<ServerEventPayloads['game:events']>(kadiSocket, 'game:events');
    expect((await ack(kadiSocket, (callback) => kadiSocket.emit('game:kadi', callback))).ok).toBe(true);
    expect(await calledEvent).toContainEqual({ type: 'KADI_CALLED', seat: callerSeat });
    expect((await store!.get(initial.roomId))!.game!.players[callerSeat]!.kadiCalled).toBe(true);
  });

  it('emits game:over with the winner identity when the engine finishes', async () => {
    const scheduler = new FakeScheduler();
    await openServer(() => 0, new InMemoryWallet(), scheduler);
    const { members } = await setupRoom(3);
    await ack(members[0]!, (callback) => members[0]!.emit('room:start', callback));
    const room = await recordFor('user1');
    const game = room.game!;
    const playerId = game.players[game.current]!.id;
    const playerSocket = members.find((_, index) => `user${index + 1}` === playerId)!;
    const allCards = [...game.players.flatMap((player) => player.hand), ...game.drawPile, ...game.discard];
    const winningCard = allCards.find((card) => card.id === '9C')!;
    const topCard = allCards.find((card) => card.id === '4C')!;
    const gameOverEvents = members.map((member) => listenOnce<ServerEventPayloads['game:over']>(member, 'game:over'));
    await store!.update(room.roomId, (record) => ({
      ...record,
      game: {
        ...record.game!,
        players: record.game!.players.map((player) => player.seat === record.game!.current ? { ...player, hand: [winningCard], kadiCalled: true } : { ...player, hand: [] }),
        drawPile: allCards.filter((card) => card.id !== winningCard.id && card.id !== topCard.id),
        discard: [topCard],
      },
      version: record.version + 1,
    }));
    const result = await ack(playerSocket, (callback) => playerSocket.emit('game:play', { items: [{ cardId: '9C' }] }, callback));
    expect(result.ok).toBe(true);
    const notices = await Promise.all(gameOverEvents);
    expect(notices).toEqual(members.map(() => ({ winnerSeat: game.current, winnerUserId: playerId, pot: 600, settlement: 'DONE' })));
    expect((await store!.get(room.roomId))!.phase).toBe('FINISHED');
    expect((await store!.get(room.roomId))!.settlement).toBe('DONE');
    expect(await wallet!.getBalance(playerId)).toBe(1_400);
    expect((await wallet!.getRoomPoints(room.roomId))[playerId]).toBe(3);
    expect(scheduler.latest().cleared).toBe(true);
  });

  it('keeps failed payouts pending and retries them idempotently', async () => {
    const flaky = new FlakyWallet();
    await openServer(() => 0, flaky);
    const { members } = await setupRoom(3);
    await ack(members[0]!, (callback) => members[0]!.emit('room:start', callback));
    const room = await recordFor('user1');
    const game = room.game!;
    const playerId = game.players[game.current]!.id;
    const playerSocket = members.find((_, index) => `user${index + 1}` === playerId)!;
    const allCards = [...game.players.flatMap((player) => player.hand), ...game.drawPile, ...game.discard];
    const winningCard = allCards.find((card) => card.id === '9C')!;
    const topCard = allCards.find((card) => card.id === '4C')!;
    await store!.update(room.roomId, (record) => ({
      ...record,
      game: {
        ...record.game!,
        players: record.game!.players.map((player) => player.seat === record.game!.current ? { ...player, hand: [winningCard], kadiCalled: true } : { ...player, hand: [] }),
        drawPile: allCards.filter((card) => card.id !== winningCard.id && card.id !== topCard.id),
        discard: [topCard],
      },
      version: record.version + 1,
    }));
    const pendingNotice = listenOnce<ServerEventPayloads['game:over']>(playerSocket, 'game:over');
    expect((await ack(playerSocket, (callback) => playerSocket.emit('game:play', { items: [{ cardId: '9C' }] }, callback))).ok).toBe(true);
    expect(await pendingNotice).toMatchObject({ settlement: 'PENDING', pot: 600, winnerUserId: playerId });
    expect((await store!.get(room.roomId))!.settlement).toBe('PENDING');
    flaky.failSettlement = false;
    await server!.retryPendingSettlements();
    await server!.retryPendingSettlements();
    expect((await store!.get(room.roomId))!.settlement).toBe('DONE');
    expect(await flaky.getBalance(playerId)).toBe(1_400);
    expect((await flaky.getRoomPoints(room.roomId))[playerId]).toBe(3);
  });

  it('serializes simultaneous actions in a room without losing an action', async () => {
    await openServer();
    const { members } = await setupRoom(3);
    await ack(members[0]!, (callback) => members[0]!.emit('room:start', callback));
    const initial = await setDrawOnlyState(await recordFor('user1'));
    const currentSeat = initial.game!.current;
    const currentUser = initial.game!.players[currentSeat]!.id;
    const socket = members.find((_, index) => `user${index + 1}` === currentUser)!;
    const initialVersion = initial.version;
    const outcomes = await Promise.all([
      ack(socket, (callback) => socket.emit('game:draw', callback)),
      ack(socket, (callback) => socket.emit('game:draw', callback)),
    ]);
    expect(outcomes.filter((result) => result.ok)).toHaveLength(1);
    expect(outcomes.filter((result) => !result.ok)).toHaveLength(1);
    const final = await store!.get(initial.roomId);
    expect(final!.version).toBe(initialVersion + 1);
    expect(final!.game!.players[currentSeat]!.hand).toHaveLength(3);
  });

  it('marks disconnects and resends room plus private game state on reconnect', async () => {
    await openServer();
    const { members } = await setupRoom(2);
    await ack(members[0]!, (callback) => members[0]!.emit('room:start', callback));
    const first = members[0]!;
    const userId = 'user1';
    const roomBefore = await recordFor(userId);
    const seat = roomBefore.game!.players.find((player) => player.id === userId)!.seat;
    const roomUpdate = listenUntil<PublicRoomState>(members[1]!, 'room:state', (state) => state.members.find((member) => member.userId === userId)?.connected === false);
    first.disconnect();
    const disconnected = await roomUpdate;
    expect(disconnected.members.find((member) => member.userId === userId)?.connected).toBe(false);
    const reconnectedRoom = listenUntil<PublicRoomState>(members[1]!, 'room:state', (state) => state.members.find((member) => member.userId === userId)?.connected === true);
    const newSocket = await client(userId);
    const roomState = await reconnectedRoom;
    expect(roomState.members.find((member) => member.userId === userId)?.connected).toBe(true);
    const reconnectPayloads = emitted.get(socketId(newSocket))!;
    expect(reconnectPayloads.some((payload) => payload.includes('"event":"room:state"'))).toBe(true);
    const gamePayload = reconnectPayloads.find((payload) => payload.includes('"event":"game:state"'));
    expect(gamePayload).toBeDefined();
    const parsed = JSON.parse(gamePayload!) as { args: ServerEventPayloads['game:state'][] };
    expect(parsed.args[0]!.players.find((player) => player.seat === seat)?.hand).toHaveLength(3);
    const reconnectGame = (await recordFor(userId)).game!;
    expect(parsed.args[0]!.legalCardIds).toEqual(seat === reconnectGame.current ? expect.any(Array) : []);
  });

  it('keeps a member connected until the last of their sockets closes', async () => {
    await openServer();
    const { members } = await setupRoom(2);
    const primary = members[0]!;
    const roomId = (await recordFor('user1')).roomId;
    const secondary = await client('user1');

    primary.disconnect();
    await settle();
    expect((await store!.get(roomId))!.members.find((member) => member.userId === 'user1')?.connected).toBe(true);

    const disconnected = listenUntil<PublicRoomState>(members[1]!, 'room:state', (state) =>
      state.members.find((member) => member.userId === 'user1')?.connected === false);
    secondary.disconnect();
    expect((await disconnected).members.find((member) => member.userId === 'user1')?.connected).toBe(false);
  });

  it('times out at 15 seconds and re-arms for the next turn', async () => {
    const scheduler = new FakeScheduler();
    await openServer(() => 0, new InMemoryWallet(), scheduler);
    const { members } = await setupRoom(3);
    await ack(members[0]!, (callback) => members[0]!.emit('room:start', callback));
    const before = await recordFor('user1');
    const firstTimer = scheduler.latest();
    expect(firstTimer.ms).toBe(15_000);
    currentTime += 15_000;
    const events = members.map((member) => listenOnce<ServerEventPayloads['game:events']>(member, 'game:events'));
    scheduler.fire(firstTimer.id);
    await Promise.all(events);
    const after = (await store!.get(before.roomId))!;
    expect(after.game!.players[before.game!.current]!.timeouts).toBe(1);
    expect(after.game!.current).toBe((before.game!.current + 1) % 3);
    expect(scheduler.latest().ms).toBe(15_000);
    const nextTimer = scheduler.latest();
    await server!.close();
    server = null;
    expect(scheduler.tasks.get(nextTimer.id)?.cleared).toBe(true);
  });

  it('ignores a stale timer callback after a player action advances the turn', async () => {
    const scheduler = new FakeScheduler();
    await openServer(() => 0, new InMemoryWallet(), scheduler);
    const { members } = await setupRoom(3);
    await ack(members[0]!, (callback) => members[0]!.emit('room:start', callback));
    const initial = await setDrawOnlyState(await recordFor('user1'));
    const stale = scheduler.latest();
    const actingUser = initial.game!.players[initial.game!.current]!.id;
    const actingSocket = members[Number(actingUser.slice(-1)) - 1]!;
    expect((await ack(actingSocket, (callback) => actingSocket.emit('game:draw', callback))).ok).toBe(true);
    const version = (await store!.get(initial.roomId))!.version;
    scheduler.fire(stale.id, true);
    await settle();
    expect((await store!.get(initial.roomId))!.version).toBe(version);
  });

  it('serializes a timer firing and player action at the same instant into one valid transition', async () => {
    const scheduler = new FakeScheduler();
    await openServer(() => 0, new InMemoryWallet(), scheduler);
    const { members } = await setupRoom(3);
    await ack(members[0]!, (callback) => members[0]!.emit('room:start', callback));
    const initial = await setDrawOnlyState(await recordFor('user1'));
    const current = initial.game!.players[initial.game!.current]!;
    const activeSocket = members.find((_, index) => `user${index + 1}` === current.id)!;
    const beforeVersion = initial.version;
    currentTime = initial.game!.deadline;
    scheduler.fire(scheduler.latest().id);
    const actionResult = await ack(activeSocket, (callback) => activeSocket.emit('game:draw', callback));
    await settle();
    const after = (await store!.get(initial.roomId))!;
    expect(after.version).toBe(beforeVersion + 1);
    expect(after.game!.current).not.toBe(initial.game!.current);
    expect([null, 'NOT_YOUR_TURN']).toContain(resultCode(actionResult));
  });

  it('re-arms early timeout callbacks at most five times per deadline', async () => {
    const scheduler = new FakeScheduler();
    await openServer(() => 0, new InMemoryWallet(), scheduler);
    const { members } = await setupRoom(3);
    await ack(members[0]!, (callback) => members[0]!.emit('room:start', callback));
    let task = scheduler.latest();
    for (let attempt = 0; attempt < 5; attempt += 1) {
      scheduler.fire(task.id);
      await settle();
      task = scheduler.latest();
    }
    const count = scheduler.tasks.size;
    scheduler.fire(task.id);
    await settle();
    expect(scheduler.tasks.size).toBe(count);
    expect((await recordFor('user1')).game!.players[(await recordFor('user1')).game!.current]!.timeouts).toBe(0);
  });

  it('times out a pending ANSWER at its unchanged deadline', async () => {
    const scheduler = new FakeScheduler();
    await openServer(() => 0, new InMemoryWallet(), scheduler);
    const { members } = await setupRoom(3);
    await ack(members[0]!, (callback) => members[0]!.emit('room:start', callback));
    const before = await recordFor('user1');
    const game = { ...before.game!, pending: { kind: 'ANSWER' as const, suit: 'H' as const } };
    await store!.update(before.roomId, (record) => ({ ...record, game, version: record.version + 1 }));
    const deadline = game.deadline;
    currentTime = deadline;
    const events = members.map((member) => listenOnce<ServerEventPayloads['game:events']>(member, 'game:events'));
    scheduler.fire(scheduler.latest().id);
    await Promise.all(events);
    const after = (await store!.get(before.roomId))!;
    expect(after.game!.pending).toBeNull();
    expect(after.game!.players[before.game!.current]!.hand).toHaveLength(4);
    expect(after.game!.deadline).toBe(deadline + 15_000);
  });

  it('removes seats after three timeouts and pays the last ACTIVE player exactly once', async () => {
    const scheduler = new FakeScheduler();
    await openServer(() => 0, new InMemoryWallet(), scheduler);
    const { members } = await setupRoom(3);
    await ack(members[0]!, (callback) => members[0]!.emit('room:start', callback));
    let record = await recordFor('user1');
    await store!.update(record.roomId, (current) => ({ ...current, game: { ...current.game!, drawCap: 10 }, version: current.version + 1 }));
    let removedEvents: ServerEventPayloads['game:events'][] = [];
    let gameOver: Promise<ServerEventPayloads['game:over']>[] = [];
    for (let turn = 0; turn < 8; turn += 1) {
      record = (await store!.get(record.roomId))!;
      currentTime = record.game!.deadline;
      const emittedEvents = listenOnce<ServerEventPayloads['game:events']>(members[0]!, 'game:events');
      if (turn === 7) gameOver = members.map((member) => listenOnce<ServerEventPayloads['game:over']>(member, 'game:over'));
      scheduler.fire(scheduler.latest().id);
      const events = await emittedEvents;
      if (events.some((event) => event.type === 'REMOVED' && event.reason === 'TIMEOUTS')) removedEvents.push(events);
      await settle();
    }
    const finished = (await store!.get(record.roomId))!;
    expect(removedEvents).toHaveLength(2);
    expect(finished.phase).toBe('FINISHED');
    expect(finished.game!.players.filter((player) => player.status === 'ACTIVE')).toHaveLength(1);
    const winnerId = finished.game!.players[finished.game!.winnerSeat!]!.id;
    expect(await Promise.all(gameOver)).toEqual(members.map(() => ({ winnerSeat: finished.game!.winnerSeat, winnerUserId: winnerId, pot: 600, settlement: 'DONE' })));
    expect(finished.settlement).toBe('DONE');
    expect(await wallet!.getBalance(winnerId)).toBe(1_400);
    await server!.retryPendingSettlements();
    expect(await wallet!.getBalance(winnerId)).toBe(1_400);
    expect((await wallet!.getRoomPoints(record.roomId))[winnerId]).toBe(3);
  });

  it('eliminates a seat when a timeout draw exceeds drawCap', async () => {
    const scheduler = new FakeScheduler();
    await openServer(() => 0, new InMemoryWallet(), scheduler);
    const { members } = await setupRoom(3);
    await ack(members[0]!, (callback) => members[0]!.emit('room:start', callback));
    const record = await recordFor('user1');
    await store!.update(record.roomId, (current) => ({ ...current, game: { ...current.game!, drawCap: 3 }, version: current.version + 1 }));
    currentTime = record.game!.deadline;
    const events = listenOnce<ServerEventPayloads['game:events']>(members[0]!, 'game:events');
    scheduler.fire(scheduler.latest().id);
    expect(await events).toContainEqual({ type: 'ELIMINATED', seat: record.game!.current });
    const updated = (await store!.get(record.roomId))!;
    expect(updated.game!.players[record.game!.current]!.status).toBe('ELIMINATED');
  });

  it('syncs room and private game state only to the requester and reports NOT_IN_ROOM', async () => {
    await openServer();
    const { members } = await setupRoom(3);
    await ack(members[0]!, (callback) => members[0]!.emit('room:start', callback));
    await settle();
    const requester = members[0]!;
    const othersBefore = members.slice(1).map((member) => emitted.get(socketId(member))!.length);
    const roomState = listenOnce<PublicRoomState>(requester, 'room:state');
    const gameState = listenOnce<ServerEventPayloads['game:state']>(requester, 'game:state');
    expect((await ack(requester, (callback) => requester.emit('game:sync', callback))).ok).toBe(true);
    expect((await roomState).members).toHaveLength(3);
    expect((await gameState).players).toHaveLength(3);
    members.slice(1).forEach((member, index) => expect(emitted.get(socketId(member))!.length).toBe(othersBefore[index]));
    const outside = await client('outside');
    expect(resultCode(await ack(outside, (callback) => outside.emit('game:sync', callback)))).toBe('NOT_IN_ROOM');
  });

  it('forfeits an active leaver without debiting the ledger and clears activeRoomCode', async () => {
    await openServer();
    const { members } = await setupRoom(3);
    await ack(members[0]!, (callback) => members[0]!.emit('room:start', callback));
    const before = await recordFor('user2');
    const pointsBefore = await wallet!.getRoomPoints(before.roomId);
    expect((await ack(members[1]!, (callback) => members[1]!.emit('room:leave', callback))).ok).toBe(true);
    const after = (await store!.get(before.roomId))!;
    expect(after.members.find((member) => member.userId === 'user2')?.forfeited).toBe(true);
    expect(await server!.getActiveRoomCode('user2')).toBeNull();
    expect(await wallet!.getBalance('user2')).toBe(800);
    expect(await wallet!.getRoomPoints(before.roomId)).toEqual(pointsBefore);
    expect(after.game!.players.find((player) => player.id === 'user2')?.status).toBe('REMOVED');
  });

  it('drops disconnected members before escrow and returns NOT_ENOUGH_PLAYERS when fewer than two remain', async () => {
    await openServer();
    const { members } = await setupRoom(3);
    const room = await recordFor('user1');
    const state = listenUntil<PublicRoomState>(members[0]!, 'room:state', (value) => value.members.length === 2);
    members[2]!.disconnect();
    await settle();
    expect((await ack(members[0]!, (callback) => members[0]!.emit('room:start', callback))).ok).toBe(true);
    expect((await state).members.map((member) => member.userId)).toEqual(['user1', 'user2']);
    expect((await store!.get(room.roomId))!.members.map((member) => member.userId)).toEqual(['user1', 'user2']);
    expect(await wallet!.getBalance('user1')).toBe(800);
    expect(await wallet!.getBalance('user2')).toBe(800);
    expect(await wallet!.getBalance('user3')).toBe(1_000);
    expect(await server!.getActiveRoomCode('user3')).toBeNull();

    await server!.close();
    server = null;
    await openServer();
    const two = await setupRoom(2);
    const onlyRoom = await recordFor('user1');
    two.members[1]!.disconnect();
    await settle();
    expect(resultCode(await ack(two.members[0]!, (callback) => two.members[0]!.emit('room:start', callback)))).toBe('NOT_ENOUGH_PLAYERS');
    expect((await store!.get(onlyRoom.roomId))!.members.map((member) => member.userId)).toEqual(['user1']);
    expect(await wallet!.getBalance('user1')).toBe(1_000);
    expect(await wallet!.listEscrowedGames()).toEqual([]);
  });

  it('excludes a forfeited member from the finished room and the next game', async () => {
    await openServer(() => 0);
    const { members } = await setupRoom(3);
    await ack(members[0]!, (callback) => members[0]!.emit('room:start', callback));
    expect((await ack(members[1]!, (callback) => members[1]!.emit('room:leave', callback))).ok).toBe(true);
    const room = await recordFor('user1');
    const game = room.game!;
    const cards = [...game.players.flatMap((player) => player.hand), ...game.drawPile, ...game.discard];
    const winnerCard = cards.find((card) => card.id === '9C')!;
    const topCard = cards.find((card) => card.id === '4C')!;
    await store!.update(room.roomId, (record) => ({
      ...record,
      game: {
        ...record.game!, current: 0,
        players: record.game!.players.map((player) => player.seat === 0
          ? { ...player, hand: [winnerCard], kadiCalled: true }
          : { ...player, hand: [] }),
        drawPile: cards.filter((card) => card.id !== winnerCard.id && card.id !== topCard.id),
        discard: [topCard],
      },
      version: record.version + 1,
    }));
    const finishedRoomState = listenUntil<PublicRoomState>(members[0]!, 'room:state', (state) => state.phase === 'FINISHED');
    expect((await ack(members[0]!, (callback) => members[0]!.emit('game:play', { items: [{ cardId: '9C' }] }, callback))).ok).toBe(true);
    const finished = (await store!.get(room.roomId))!;
    expect(finished.phase).toBe('FINISHED');
    expect(finished.members.some((member) => member.userId === 'user2' && member.forfeited)).toBe(true);
    expect((await finishedRoomState).members.map((member) => member.userId)).toEqual(['user1', 'user3']);
    expect((await ack(members[0]!, (callback) => members[0]!.emit('room:start', callback))).ok).toBe(true);
    expect((await store!.get(room.roomId))!.game!.players.map((player) => player.id)).toEqual(['user1', 'user3']);
    expect((await store!.get(room.roomId))!.members.map((member) => member.userId)).toEqual(['user1', 'user3']);
    expect(await wallet!.getBalance('user2')).toBe(800);
  });

  it('recovers active rooms disconnected, re-arms the timer, and fires an overdue timeout once', async () => {
    const scheduler = new FakeScheduler();
    await openServer(() => 0, new InMemoryWallet(), scheduler);
    const { members } = await setupRoom(3);
    await ack(members[0]!, (callback) => members[0]!.emit('room:start', callback));
    const room = await recordFor('user1');
    currentTime = room.game!.deadline + 1;
    await server!.close();
    server = createServer({
      auth: { verify: async (token) => ({ userId: token, displayName: null }) },
      store: store!, wallet: wallet!, userStore: userStore!, rng: () => 0,
      now: () => currentTime, scheduler, idGenerator: () => 'recovery-test-id',
    });
    await server!.recoverRooms();
    await server!.recoverRooms();
    expect((await store!.get(room.roomId))!.members.every((member) => !member.connected)).toBe(true);
    expect(scheduler.latest().ms).toBe(0);
    const timer = scheduler.latest();
    scheduler.fire(timer.id);
    await settle();
    const after = (await store!.get(room.roomId))!;
    expect(after.game!.players[room.game!.current]!.timeouts).toBe(1);
    expect(after.game!.current).toBe((room.game!.current + 1) % 3);
  });

  it('resumes an unsettled active game and retains its escrow after a server restart', async () => {
    await openServer();
    const { members } = await setupRoom(2);
    expect((await ack(members[0]!, (callback) => members[0]!.emit('room:start', callback))).ok).toBe(true);
    const active = await recordFor('user1');
    expect(await wallet!.getBalance('user1')).toBe(800);
    expect(await wallet!.getBalance('user2')).toBe(800);
    await server!.close();
    server = null;
    await settle();
    server = createServer({
      auth: { verify: async (token) => ({ userId: token, displayName: null }) },
      store: store!,
      wallet: wallet!,
      userStore: userStore!,
      rng: () => 0,
      now: () => 2_000,
      idGenerator: () => 'recovery-test-id',
    });
    await server.retryPendingSettlements();
    await server.recoverRooms();
    await server.listen(0);
    const recovered = await store!.get(active.roomId);
    expect(recovered).toMatchObject({ phase: 'PLAYING', settlement: 'NONE', gameId: active.gameId, pot: 400 });
    expect(recovered?.members.every((member) => !member.connected)).toBe(true);
    expect(await wallet!.getBalance('user1')).toBe(800);
    expect(await wallet!.getBalance('user2')).toBe(800);
    expect(await wallet!.listEscrowedGames()).toHaveLength(1);
  });

  it('refunds orphan escrow created before the room start was persisted', async () => {
    await openServer();
    await Promise.all([client('orphan-a'), client('orphan-b')]);
    expect(await wallet!.escrowGame({ gameId: 'orphaned-game', roomId: 'room-not-yet-written', userIds: ['orphan-a', 'orphan-b'], buyIn: 200 })).toMatchObject({ ok: true, pot: 400 });
    expect(await wallet!.getBalance('orphan-a')).toBe(800);
    await server!.close();
    server = null;
    await settle();
    server = createServer({
      auth: { verify: async (token) => ({ userId: token, displayName: null }) },
      store: store!,
      wallet: wallet!,
      userStore: userStore!,
      rng: () => 0,
      now: () => 2_000,
      idGenerator: () => 'recovery-test-id',
    });
    await server.retryPendingSettlements();
    await server.listen(0);
    expect(await wallet!.getBalance('orphan-a')).toBe(1_000);
    expect(await wallet!.getBalance('orphan-b')).toBe(1_000);
    expect(await wallet!.listEscrowedGames()).toEqual([]);
  });

  it('refunds all buy-ins and awards no points for a void game with no ACTIVE players', async () => {
    await openServer();
    const { members } = await setupRoom(2);
    await ack(members[0]!, (callback) => members[0]!.emit('room:start', callback));
    const room = await recordFor('user1');
    const game = room.game!;
    const top = game.discard.at(-1)!;
    const allCards = [...game.players.flatMap((player) => player.hand), ...game.drawPile, ...game.discard];
    const held = allCards.find((card) => card.id !== top.id)!;
    await store!.update(room.roomId, (record) => ({
      ...record,
      game: {
        ...record.game!,
        current: 0,
        drawCap: 1,
        pending: { kind: 'DRAW', total: 1 },
        players: record.game!.players.map((player, seat) => ({
          ...player,
          status: seat === 0 ? 'ACTIVE' : 'ELIMINATED',
          hand: seat === 0 ? [held] : [],
        })),
        discard: [top],
        drawPile: allCards.filter((card) => card.id !== top.id && card.id !== held.id),
      },
      version: record.version + 1,
    }));
    const gameOver = members.map((member) => listenOnce<ServerEventPayloads['game:over']>(member, 'game:over'));
    expect((await ack(members[0]!, (callback) => members[0]!.emit('game:draw', callback))).ok).toBe(true);
    expect(await Promise.all(gameOver)).toEqual(members.map(() => ({ winnerSeat: null, winnerUserId: null, pot: 400, settlement: 'REFUNDED' })));
    const finished = (await store!.get(room.roomId))!;
    expect(finished).toMatchObject({ phase: 'FINISHED', settlement: 'REFUNDED', lastWinnerUserId: null });
    expect(await wallet!.getBalance('user1')).toBe(1_000);
    expect(await wallet!.getBalance('user2')).toBe(1_000);
    expect(await wallet!.getRoomPoints(room.roomId)).toEqual({});
  });

  it('transfers host to the earliest remaining member and deletes an empty room', async () => {
    await openServer();
    const { members } = await setupRoom(3);
    const room = await recordFor('user1');
    expect((await ack(members[0]!, (callback) => members[0]!.emit('room:leave', callback))).ok).toBe(true);
    expect((await recordFor('user2')).hostId).toBe('user2');
    expect((await ack(members[1]!, (callback) => members[1]!.emit('room:start', callback))).ok).toBe(true);
  });

  it('deletes a room and releases its code when the last member leaves', async () => {
    await openServer();
    const solo = await client('solo-host');
    const code = await createRoom(solo);
    const soloRoom = await recordFor('solo-host');
    expect((await ack(solo, (callback) => solo.emit('room:leave', callback))).ok).toBe(true);
    expect(await store!.get(soloRoom.roomId)).toBeNull();
    expect(await store!.getByCode(code)).toBeNull();
  });

  it('reassigns seats by join order and chooses an RNG starter when the winner left', async () => {
    await openServer(() => 0);
    const { members, code } = await setupRoom(3);
    await ack(members[0]!, (callback) => members[0]!.emit('room:start', callback));
    const active = await recordFor('user1');
    const winnerSeat = 1;
    const winnerId = active.game!.players[winnerSeat]!.id;
    await store!.update(active.roomId, (record) => ({
      ...record,
      phase: 'FINISHED',
      game: { ...record.game!, phase: 'FINISHED', winnerSeat },
      lastWinnerUserId: winnerId,
      version: record.version + 1,
    }));
    const winnerSocket = members[Number(winnerId.slice(-1)) - 1]!;
    expect((await ack(members[0]!, (callback) => members[0]!.emit('room:start', callback))).ok).toBe(true);
    const winnerRematch = (await recordFor('user1')).game!;
    expect(winnerRematch.players.map((player) => player.id)).toEqual(['user1', 'user2', 'user3']);
    expect(winnerRematch.current).toBe(winnerRematch.players.find((player) => player.id === winnerId)!.seat);
    await store!.update(active.roomId, (record) => ({
      ...record,
      phase: 'FINISHED',
      game: { ...record.game!, phase: 'FINISHED', winnerSeat },
      lastWinnerUserId: winnerId,
      version: record.version + 1,
    }));
    expect((await ack(winnerSocket, (callback) => winnerSocket.emit('room:leave', callback))).ok).toBe(true);
    const newcomer = await client('user4');
    expect((await join(newcomer, code)).ok).toBe(true);
    expect((await ack(members[0]!, (callback) => members[0]!.emit('room:start', callback))).ok).toBe(true);
    const rematch = (await recordFor('user1')).game!;
    expect(rematch.players.map((player) => player.id)).toEqual(['user1', ...members.map((_, index) => `user${index + 1}`).filter((userId) => userId !== 'user1' && userId !== winnerId), 'user4']);
    expect(rematch.current).toBe(0);
  });

  it('allows a profile-less handshake, then uses a fresh profile at room-create time without reconnecting', async () => {
    await openServer();
    httpApp = createHttpApp({
      auth: { verify: async (token) => ({ userId: token, displayName: null }) },
      userStore: userStore!, wallet: wallet!, allowedOrigins: [], now: () => currentTime,
      getActiveRoomCode: (id) => server!.getActiveRoomCode(id),
    });
    const profileless = await client('profileless', false);
    const incomplete = await ack(profileless, (callback) => profileless.emit('room:create', { maxPlayers: 3, cardsPerPlayer: 3, drawCap: 5, buyIn: 200 }, callback));
    expect(resultCode(incomplete)).toBe('PROFILE_INCOMPLETE');
    const patch = await httpApp.inject({ method: 'PATCH', url: '/me', headers: { authorization: 'Bearer profileless' }, payload: { displayName: 'Amina' } });
    expect(patch.statusCode).toBe(200);
    const roomState = listenOnce<PublicRoomState>(profileless, 'room:state');
    const created = await ack(profileless, (callback) => profileless.emit('room:create', { maxPlayers: 3, cardsPerPlayer: 3, drawCap: 5, buyIn: 200 }, callback));
    expect(created.ok).toBe(true);
    expect((await roomState).members[0]?.displayName).toBe('Amina');
    const roomCode = (await recordFor('profileless')).code;
    const me = await httpApp.inject({ method: 'GET', url: '/me', headers: { authorization: 'Bearer profileless' } });
    expect(me.json()).toMatchObject({ userId: 'profileless', displayName: 'Amina', activeRoomCode: roomCode });
    const renamed = await httpApp.inject({ method: 'PATCH', url: '/me', headers: { authorization: 'Bearer profileless' }, payload: { displayName: 'Amina B' } });
    expect(renamed.statusCode).toBe(200);
    expect((await recordFor('profileless')).members[0]?.displayName).toBe('Amina');
  });

  it('rate-limits only failed joins and resets the per-user window after sixty seconds', async () => {
    await openServer();
    const joiner = await client('join-rate-user');
    for (let index = 0; index < 9; index += 1) expect(resultCode(await join(joiner, 'AAAAAA'))).toBe('ROOM_NOT_FOUND');
    const host = await client('join-rate-host');
    const code = await createRoom(host);
    expect((await join(joiner, code)).ok).toBe(true);
    expect((await ack(joiner, (callback) => joiner.emit('room:leave', callback))).ok).toBe(true);
    expect(resultCode(await join(joiner, 'BBBBBB'))).toBe('ROOM_NOT_FOUND');
    expect(resultCode(await join(joiner, 'CCCCCC'))).toBe('RATE_LIMITED');
    currentTime += 60_001;
    expect(resultCode(await join(joiner, 'DDDDDD'))).toBe('ROOM_NOT_FOUND');
  });


});
