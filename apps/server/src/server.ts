import { createServer as createHttpServer, type Server as HttpServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { Server as SocketServer, type Socket } from 'socket.io';
import { applyAction, createGame, legalCardIds, viewFor, type Action, type EngineError, type GameView, type PlayItem } from '@street/engine';
import { codePayload, createPayload, playPayload } from './schemas.js';
import type { Ack, AckResult, AuthIdentity, AuthVerifier, GameStatePayload, PublicRoomState, RoomConfig, RoomRecord, RoomStore, ServerError, ServerEventPayloads } from './types.js';
import type { WalletService } from './wallet/index.js';
import type { UserStore } from './types.js';

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const ROOM_PREFIX = 'street:';
const MAX_HTTP_BUFFER_SIZE = 10 * 1024;

type ClientEvents = {
  'room:create': (payload: unknown, ack: Ack) => void;
  'room:info': (payload: unknown, ack: Ack) => void;
  'room:join': (payload: unknown, ack: Ack) => void;
  'room:leave': (ack: Ack) => void;
  'room:start': (ack: Ack) => void;
  'game:play': (payload: unknown, ack: Ack) => void;
  'game:draw': (ack: Ack) => void;
  'game:kadi': (ack: Ack) => void;
  'game:sync': (ack: Ack) => void;
  'wallet:get': (ack: Ack) => void;
};
type ServerEvents = {
  'room:state': (payload: PublicRoomState) => void;
  'room:sync:error': (payload: { message: string }) => void;
  'game:state': (payload: GameStatePayload) => void;
  'game:events': (payload: ServerEventPayloads['game:events']) => void;
  'game:over': (payload: ServerEventPayloads['game:over']) => void;
  'wallet:balance': (payload: ServerEventPayloads['wallet:balance']) => void;
};
type SocketData = { identity: AuthIdentity };
type StreetSocket = Socket<ClientEvents, ServerEvents, Record<string, never>, SocketData>;

export type CreateServerOptions = {
  auth: AuthVerifier;
  store: RoomStore;
  wallet: WalletService;
  rng?: () => number;
  now?: () => number;
  scheduler?: Scheduler;
  idGenerator?: () => string;
  userStore: UserStore;
  httpServer?: HttpServer;
  allowedOrigins?: string[];
};
export interface Scheduler {
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}
export type StreetServer = {
  io: SocketServer<ClientEvents, ServerEvents, Record<string, never>, SocketData>;
  httpServer: HttpServer;
  listen(port: number, host?: string): Promise<void>;
  retryPendingSettlements(): Promise<void>;
  recoverRooms(): Promise<void>;
  close(): Promise<void>;
  getActiveRoomCode(userId: string): Promise<string | null>;
};

type TimerIdentity = { current: number; deadline: number };
type TimerSlot = TimerIdentity & { handle: unknown; earlyRetries: number };
type CommitSource = 'PLAYER' | 'TIMER' | 'LEAVE';

function ok(ack: Ack, data?: unknown): void {
  ack(data === undefined ? { ok: true } : { ok: true, data });
}
function fail(ack: Ack, code: ServerError, message: string): void {
  ack({ ok: false, error: { code, message } });
}
function sendError(ack: Ack, code: ServerError): void {
  fail(ack, code, code.replaceAll('_', ' ').toLowerCase());
}
function sendInsufficientFunds(ack: Ack, userIds: string[]): void {
  ack({ ok: false, error: { code: 'INSUFFICIENT_FUNDS', message: 'insufficient funds', userIds } });
}
function sendStorageError(ack: Ack, error: unknown): void {
  if (error instanceof Error && error.message === 'ALREADY_IN_ROOM') sendError(ack, 'ALREADY_IN_ROOM');
  else sendError(ack, 'UNSPECIFIED_RULE');
}
function emptyPayloadAck(args: unknown[]): Ack | null {
  const candidate = args.at(-1);
  if (typeof candidate !== 'function') return null;
  const ack = candidate as Ack;
  if (args.length !== 1) {
    sendError(ack, 'INVALID_PAYLOAD');
    return null;
  }
  return ack;
}
function validRandom(rng: () => number): number {
  const value = rng();
  if (!Number.isFinite(value) || value < 0 || value >= 1) throw new RangeError('RNG must return a value in [0, 1)');
  return value;
}
function createCode(rng: () => number): string {
  let code = '';
  for (let i = 0; i < 6; i += 1) code += CODE_ALPHABET[Math.floor(validRandom(rng) * CODE_ALPHABET.length)];
  return code;
}
function roomChannel(roomId: string): string { return `${ROOM_PREFIX}${roomId}`; }
function phaseForView(record: RoomRecord): PublicRoomState['phase'] { return record.phase; }
function publicRoomState(record: RoomRecord, roomPoints: Record<string, number>): PublicRoomState {
  const currentSeats = record.phase === 'PLAYING' && record.game ? new Map(record.game.players.map((player) => [player.id, player.seat])) : null;
  return {
    code: record.code,
    hostId: record.hostId,
    config: { ...record.config },
    phase: phaseForView(record),
    members: record.members.filter((member) => !(record.phase === 'FINISHED' && member.forfeited)).map((member, index) => ({
      userId: member.userId,
      displayName: member.displayName,
      seat: currentSeats?.get(member.userId) ?? (record.phase === 'LOBBY' ? index : null),
      connected: member.connected,
      points: roomPoints[member.userId] ?? 0,
    })),
  };
}
function cardViews(record: RoomRecord): Array<{ userId: string; seat: number; view: GameView }> {
  if (!record.game) return [];
  const results: Array<{ userId: string; seat: number; view: GameView }> = [];
  for (const player of record.game.players) {
    if (!record.members.some((member) => member.userId === player.id && member.connected && !member.forfeited)) continue;
    results.push({ userId: player.id, seat: player.seat, view: viewFor(record.game, player.seat) });
  }
  return results;
}
export function createServer(options: CreateServerOptions): StreetServer {
  const rng = options.rng ?? Math.random;
  const now = options.now ?? Date.now;
  const scheduler = options.scheduler ?? {
    setTimeout: (fn: () => void, ms: number): unknown => setTimeout(fn, ms),
    clearTimeout: (handle: unknown): void => clearTimeout(handle as ReturnType<typeof setTimeout>),
  };
  const idGenerator = options.idGenerator ?? randomUUID;
  const httpServer = options.httpServer ?? createHttpServer();
  const allowedOrigins = options.allowedOrigins ?? [];
  const io = new SocketServer<ClientEvents, ServerEvents, Record<string, never>, SocketData>(httpServer, {
    maxHttpBufferSize: MAX_HTTP_BUFFER_SIZE,
    pingInterval: 10_000,
    pingTimeout: 5_000,
    cors: { origin: allowedOrigins },
    allowRequest: (request, callback) => {
      const origin = request.headers.origin;
      callback(null, origin === undefined || allowedOrigins.includes(origin));
    },
  });
  const socketsByUser = new Map<string, Set<string>>();
  const userChains = new Map<string, Promise<void>>();
  const roomChains = new Map<string, Promise<void>>();
  const roomByUserId = new Map<string, string>();
  const joinFailures = new Map<string, number[]>();
  const timersByRoom = new Map<string, TimerSlot>();

  const joinUserRoom = (userId: string, roomId: string): void => {
    for (const socketId of socketsByUser.get(userId) ?? []) io.sockets.sockets.get(socketId)?.join(roomChannel(roomId));
  };
  const leaveUserRoom = (userId: string, roomId: string): void => {
    for (const socketId of socketsByUser.get(userId) ?? []) io.sockets.sockets.get(socketId)?.leave(roomChannel(roomId));
  };
  const clearTimer = (roomId: string): void => {
    const timer = timersByRoom.get(roomId);
    if (timer) scheduler.clearTimeout(timer.handle);
    timersByRoom.delete(roomId);
  };

  const withUserLock = async <T>(userId: string, operation: () => Promise<T>): Promise<T> => {
    const previous = userChains.get(userId) ?? Promise.resolve();
    let release: () => void = () => undefined;
    const hold = new Promise<void>((resolve) => { release = resolve; });
    const tail = previous.then(() => hold);
    userChains.set(userId, tail);
    await previous;
    try { return await operation(); }
    finally {
      release();
      if (userChains.get(userId) === tail) userChains.delete(userId);
    }
  };

  const findMemberRoom = async (userId: string): Promise<RoomRecord | null> => {
    const knownRoomId = roomByUserId.get(userId);
    if (knownRoomId) {
      const known = await options.store.get(knownRoomId);
      if (known?.members.some((member) => member.userId === userId && !member.forfeited)) return known;
      roomByUserId.delete(userId);
    }
    const indexedStore = options.store as RoomStore & { findByMember?: (id: string) => Promise<RoomRecord | null> };
    const recovered = await indexedStore.findByMember?.(userId) ?? null;
    if (recovered?.members.some((member) => member.userId === userId && !member.forfeited)) roomByUserId.set(userId, recovered.roomId);
    else if (recovered) return null;
    return recovered;
  };

  const withRoomLock = async <T>(roomId: string, operation: () => Promise<T>): Promise<T> => {
    const previous = roomChains.get(roomId) ?? Promise.resolve();
    let release: () => void = () => undefined;
    const hold = new Promise<void>((resolve) => { release = resolve; });
    const tail = previous.then(() => hold);
    roomChains.set(roomId, tail);
    await previous;
    try { return await operation(); }
    finally { release(); if (roomChains.get(roomId) === tail) roomChains.delete(roomId); }
  };

  const emitRoom = async (record: RoomRecord): Promise<void> => {
    const points = await options.wallet.getRoomPoints(record.roomId);
    io.to(roomChannel(record.roomId)).emit('room:state', publicRoomState(record, points));
  };
  const emitUserBalance = async (userId: string): Promise<number> => {
    const balance = await options.wallet.getBalance(userId);
    for (const socketId of socketsByUser.get(userId) ?? []) io.to(socketId).emit('wallet:balance', { balance });
    return balance;
  };
  const emitRoomBalances = async (record: RoomRecord): Promise<void> => {
    await Promise.all(record.members.map((member) => emitUserBalance(member.userId)));
  };
  const emitGameViews = async (record: RoomRecord): Promise<void> => {
    for (const { userId, seat, view } of cardViews(record)) {
      const legalIds = record.phase === 'PLAYING' && record.game?.current === seat ? legalCardIds(record.game, seat) : [];
      for (const socketId of socketsByUser.get(userId) ?? []) io.to(socketId).emit('game:state', { ...view, legalCardIds: legalIds });
    }
  };
  const emitReconnectState = async (socket: StreetSocket, record: RoomRecord): Promise<void> => {
    socket.join(roomChannel(record.roomId));
    socket.emit('room:state', publicRoomState(record, await options.wallet.getRoomPoints(record.roomId)));
    const seat = record.game?.players.find((player) => player.id === socket.data.identity.userId)?.seat;
    if (record.game && seat !== undefined) {
      const legalIds = record.phase === 'PLAYING' && record.game.current === seat ? legalCardIds(record.game, seat) : [];
      socket.emit('game:state', { ...viewFor(record.game, seat), legalCardIds: legalIds });
    }
  };
  const updateConnection = async (userId: string, connected: boolean): Promise<void> => {
    const existing = await findMemberRoom(userId);
    if (!existing) return;
    if (existing.members.find((member) => member.userId === userId)?.connected === connected) return;
    const updated = await options.store.update(existing.roomId, (record) => ({
      ...record, members: record.members.map((member) => member.userId === userId ? { ...member, connected } : member), version: record.version + 1,
    }));
    await emitRoom(updated);
  };
  const roomError = async (userId: string, ack: Ack): Promise<RoomRecord | null> => {
    const record = await findMemberRoom(userId);
    if (!record) sendError(ack, 'NOT_IN_ROOM');
    return record;
  };
  const settlePendingGame = async (record: RoomRecord): Promise<void> => {
    const game = record.game;
    const winnerSeat = game?.winnerSeat;
    const winnerUserId = winnerSeat === null || winnerSeat === undefined ? undefined : game?.players[winnerSeat]?.id;
    if (!record.gameId || record.pot === null || !game || winnerSeat === null || winnerSeat === undefined || !winnerUserId) return;
    let settlement: 'DONE' | 'PENDING' = 'PENDING';
    try {
      const result = await options.wallet.settleGame({ gameId: record.gameId, winnerUserId });
      if (result.ok) {
        const updated = await options.store.update(record.roomId, (current) => current.gameId === record.gameId && current.settlement === 'PENDING'
          ? { ...current, settlement: 'DONE', version: current.version + 1 }
          : current);
        if (updated.settlement === 'DONE') {
          settlement = 'DONE';
          try { await emitRoom(updated); await emitRoomBalances(updated); } catch { /* Settlement is durable even if notifications fail. */ }
        }
      }
    } catch {
      settlement = 'PENDING';
    }
    io.to(roomChannel(record.roomId)).emit('game:over', { winnerSeat, winnerUserId, pot: record.pot, settlement });
  };

  const refundVoidedGame = async (record: RoomRecord): Promise<void> => {
    if (!record.gameId || record.pot === null || record.game?.phase !== 'FINISHED' || record.game.winnerSeat !== null) return;
    const pending = await options.store.update(record.roomId, (current) => current.gameId === record.gameId && current.phase === 'FINISHED'
      ? { ...current, settlement: 'REFUND_PENDING', version: current.version + 1 }
      : current);
    if (pending.settlement === 'REFUNDED') return;
    let status: 'PENDING' | 'REFUNDED' = 'PENDING';
    try {
      const result = await options.wallet.refundGame(record.gameId);
      if (result.ok) {
        const updated = await options.store.update(record.roomId, (current) => current.gameId === record.gameId && current.settlement === 'REFUND_PENDING'
          ? { ...current, settlement: 'REFUNDED', version: current.version + 1 }
          : current);
        if (updated.settlement === 'REFUNDED') {
          status = 'REFUNDED';
          try { await emitRoom(updated); await emitRoomBalances(updated); } catch { /* Refund is durable even if notifications fail. */ }
        }
      }
    } catch {
      status = 'PENDING';
    }
    io.to(roomChannel(record.roomId)).emit('game:over', { winnerSeat: null, winnerUserId: null, pot: record.pot, settlement: status });
  };

  const retryPendingSettlements = async (): Promise<void> => {
    const rooms = await options.store.getAll();
    for (const record of rooms) {
      if (record.phase !== 'FINISHED') continue;
      if (record.settlement === 'PENDING') await settlePendingGame(record);
      if (record.settlement === 'REFUND_PENDING') await refundVoidedGame(record);
    }
    const knownGameIds = new Set(rooms.flatMap((record) => record.gameId ? [record.gameId] : []));
    for (const escrow of await options.wallet.listEscrowedGames()) {
      if (knownGameIds.has(escrow.gameId)) continue;
      const result = await options.wallet.refundGame(escrow.gameId);
      if (!result.ok) throw new Error(`Unable to recover orphan escrow ${escrow.gameId}: ${result.error.code}`);
    }
  };

  const earlyRetriesByDeadline = new Map<string, number>();
  const armTimer = (record: RoomRecord, force = false): void => {
    const game = record.game;
    if (record.phase !== 'PLAYING' || !game) { clearTimer(record.roomId); return; }
    const old = timersByRoom.get(record.roomId);
    if (!force && old?.current === game.current && old.deadline === game.deadline) return;
    clearTimer(record.roomId);
    const current = game.current;
    const deadline = game.deadline;
    const retryKey = `${record.roomId}:${current}:${deadline}`;
    const handle = scheduler.setTimeout(() => {
      void withRoomLock(record.roomId, async () => {
        const latest = await options.store.get(record.roomId);
        if (!latest?.game || latest.phase !== 'PLAYING' || latest.game.current !== current || latest.game.deadline !== deadline) return;
        const result = await commitAction(record.roomId, { type: 'TIMEOUT', seat: current }, 'TIMER');
        if (result === 'TIMEOUT_NOT_DUE') {
          const retries = earlyRetriesByDeadline.get(retryKey) ?? 0;
          if (retries >= 5) { console.error(`Timer fired early five times for ${retryKey}`); return; }
          earlyRetriesByDeadline.set(retryKey, retries + 1);
          clearTimer(record.roomId);
          armTimer(latest);
        } else earlyRetriesByDeadline.delete(retryKey);
      }).catch(() => undefined);
    }, Math.max(0, deadline - now()));
    timersByRoom.set(record.roomId, { current, deadline, handle, earlyRetries: 0 });
  };

  const recoverRooms = async (): Promise<void> => {
    for (const room of await options.store.listActive()) {
      if (room.phase !== 'PLAYING' || !room.game) continue;
      const hadConnections = room.members.some((member) => member.connected);
      const updated = await options.store.update(room.roomId, (current) => current.phase === 'PLAYING' && current.members.some((member) => member.connected)
        ? { ...current, members: current.members.map((member) => ({ ...member, connected: false })), version: current.version + 1 }
        : current);
      if (hadConnections) await emitRoom(updated);
      armTimer(updated);
    }
  };

  const emitActionSuccess = async (record: RoomRecord, events: ServerEventPayloads['game:events']): Promise<void> => {
    await emitRoom(record);
    await emitGameViews(record);
    io.to(roomChannel(record.roomId)).emit('game:events', events);
    if (record.phase === 'FINISHED' && record.settlement === 'PENDING') await settlePendingGame(record);
    if (record.phase === 'FINISHED' && record.settlement === 'REFUND_PENDING') await refundVoidedGame(record);
  };

  const recordJoinFailure = (id: string): boolean => {
    const currentTime = now();
    const cutoff = currentTime - 60_000;
    const recent = (joinFailures.get(id) ?? []).filter((timestamp) => timestamp > cutoff);
    recent.push(currentTime);
    joinFailures.set(id, recent);
    return recent.length > 10;
  };

  const commitAction = async (roomId: string, action: Action, source: CommitSource): Promise<EngineError | null> => {
    let failure: EngineError | null = null;
    let events: ServerEventPayloads['game:events'] = [];
    let skipped = false;
    const saved = await options.store.update(roomId, (record) => {
      if (record.phase !== 'PLAYING' || !record.game) { failure = 'GAME_FINISHED'; return record; }
      if (source === 'TIMER' && (record.game.current !== action.seat || record.game.deadline !== timersByRoom.get(roomId)?.deadline)) { skipped = true; return record; }
      const leavingUserId = source === 'LEAVE' && action.type === 'LEAVE' ? record.game.players[action.seat]?.id : undefined;
      const leavingMember = leavingUserId ? record.members.find((member) => member.userId === leavingUserId) : undefined;
      const hostSuccessor = leavingUserId && record.hostId === leavingUserId ? record.members.find((member) => member.userId !== leavingUserId && !member.forfeited) : undefined;
      if (leavingUserId && (!leavingMember || (record.hostId === leavingUserId && !hostSuccessor))) {
        failure = 'UNSPECIFIED_RULE';
        console.error(`UNSPECIFIED_RULE: no host successor for ${record.roomId}`);
        return record;
      }
      const result = applyAction(record.game, action, now(), rng);
      if (!result.ok) { failure = result.error; return record; }
      events = result.events;
      const winnerId = result.state.winnerSeat === null ? null : result.state.players[result.state.winnerSeat]?.id ?? null;
      const finished = result.state.phase === 'FINISHED';
      return { ...record, phase: finished ? 'FINISHED' : 'PLAYING', game: result.state,
        settlement: finished ? winnerId === null ? 'REFUND_PENDING' : 'PENDING' : record.settlement,
        lastWinnerUserId: finished ? winnerId : record.lastWinnerUserId,
        members: leavingUserId ? record.members.map((member) => member.userId === leavingUserId ? { ...member, connected: false, forfeited: true } : member) : record.members,
        hostId: hostSuccessor?.userId ?? record.hostId, version: record.version + 1 };
    });
    if (failure) return failure;
    if (skipped) return null;
    if (source === 'LEAVE' && action.type === 'LEAVE') {
      const leavingUserId = saved.game?.players[action.seat]?.id;
      if (leavingUserId) { roomByUserId.delete(leavingUserId); leaveUserRoom(leavingUserId, roomId); }
    }
    if (saved.phase === 'FINISHED') clearTimer(roomId); else armTimer(saved, true);
    await emitActionSuccess(saved, events);
    return null;
  };

  io.use((socket, next) => {
    const token: unknown = socket.handshake.auth.token;
    if (typeof token !== 'string' || token.length === 0) {
      next(Object.assign(new Error('UNAUTHENTICATED'), { data: { code: 'UNAUTHENTICATED' } }));
      return;
    }
    void options.auth.verify(token).then(async (identity) => {
      if (!identity.userId) throw new Error('UNAUTHENTICATED');
      const profile = await options.userStore.get(identity.userId);
      socket.data.identity = { userId: identity.userId, displayName: profile?.displayName ?? null };
      next();
    }).catch(() => {
      next(Object.assign(new Error('UNAUTHENTICATED'), { data: { code: 'UNAUTHENTICATED' } }));
    });
  });

  io.on('connection', (socket) => {
    const userId = socket.data.identity.userId;
    const sockets = socketsByUser.get(userId) ?? new Set<string>();
    sockets.add(socket.id);
    socketsByUser.set(userId, sockets);
    void withUserLock(userId, async () => {
      const existing = await findMemberRoom(userId);
      if (!existing) return;
      const wasConnected = existing.members.find((member) => member.userId === userId)?.connected ?? false;
      const updated = await options.store.update(existing.roomId, (record) => {
        if (record.members.find((member) => member.userId === userId)?.connected) return record;
        return { ...record, members: record.members.map((member) => member.userId === userId ? { ...member, connected: true } : member), version: record.version + 1 };
      });
      await emitReconnectState(socket, updated);
      if (!wasConnected) await emitRoom(updated);
    }).catch((error: unknown) => {
      socket.emit('room:sync:error', { message: 'Room state could not be restored. Reconnect to retry.' });
      console.error('Unable to restore room state after reconnect', error);
    });

    socket.on('room:create', (payload, ack) => {
      const parsed = createPayload.safeParse(payload);
      if (!parsed.success || parsed.data.drawCap <= parsed.data.cardsPerPlayer) {
        sendError(ack, 'INVALID_PAYLOAD');
        return;
      }
      void withUserLock(userId, async () => {
        const profile = await options.userStore.get(userId);
        if (!profile) { sendError(ack, 'PROFILE_INCOMPLETE'); return; }
        if (await findMemberRoom(userId)) { sendError(ack, 'ALREADY_IN_ROOM'); return; }
        const config: RoomConfig = parsed.data;
        for (let attempt = 0; attempt < 32; attempt += 1) {
          const code = createCode(rng);
          const roomId = `room-${code}`;
          const record: RoomRecord = {
            roomId, code, hostId: userId, config, members: [{ userId, displayName: profile.displayName, connected: true }],
            phase: 'LOBBY', game: null, gameId: null, pot: null, settlement: 'NONE', lastWinnerUserId: null, version: 1,
          };
          try {
            await options.store.create(record);
            roomByUserId.set(userId, roomId);
            joinUserRoom(userId, roomId);
            ok(ack, { code });
            await emitRoom(record);
            return;
          } catch (error) {
            if (!(error instanceof Error) || error.message !== 'ROOM_CODE_CONFLICT') throw error;
          }
        }
        sendError(ack, 'UNSPECIFIED_RULE');
      }).catch((error: unknown) => sendStorageError(ack, error));
    });

    socket.on('room:info', (payload, ack) => {
      const parsed = codePayload.safeParse(payload);
      if (!parsed.success) { sendError(ack, 'INVALID_PAYLOAD'); return; }
      void options.store.getByCode(parsed.data.code).then((record) => {
        if (!record) { sendError(ack, 'ROOM_NOT_FOUND'); return; }
        ok(ack, { code: record.code, config: record.config, memberCount: record.members.length });
      }).catch(() => sendError(ack, 'UNSPECIFIED_RULE'));
    });

    socket.on('room:join', (payload, ack) => {
      const parsed = codePayload.safeParse(payload);
      if (!parsed.success) { sendError(ack, 'INVALID_PAYLOAD'); return; }
      void withUserLock(userId, async () => {
        const profile = await options.userStore.get(userId);
        if (!profile) { sendError(ack, 'PROFILE_INCOMPLETE'); return; }
        if (await findMemberRoom(userId)) { sendError(ack, 'ALREADY_IN_ROOM'); return; }
        const existing = await options.store.getByCode(parsed.data.code);
        if (!existing) { sendError(ack, recordJoinFailure(userId) ? 'RATE_LIMITED' : 'ROOM_NOT_FOUND'); return; }
        let failure: ServerError | null = null;
        const updated = await options.store.update(existing.roomId, (record) => {
          if (record.phase === 'PLAYING') { failure = 'GAME_ALREADY_STARTED'; return record; }
          if (record.members.length >= record.config.maxPlayers) { failure = 'ROOM_FULL'; return record; }
          return { ...record, members: [...record.members, { userId, displayName: profile.displayName, connected: true }], version: record.version + 1 };
        });
        if (failure) { sendError(ack, recordJoinFailure(userId) ? 'RATE_LIMITED' : failure); return; }
        roomByUserId.set(userId, updated.roomId);
        joinUserRoom(userId, updated.roomId);
        ok(ack, { roomId: updated.roomId });
        await emitRoom(updated);
      }).catch((error: unknown) => sendStorageError(ack, error));
    });

    socket.on('room:leave', (...args: unknown[]) => {
      const ack = emptyPayloadAck(args);
      if (!ack) return;
      void withUserLock(userId, async () => {
        const existing = await findMemberRoom(userId);
        if (!existing) { sendError(ack, 'NOT_IN_ROOM'); return; }
        await withRoomLock(existing.roomId, async () => {
          const current = await options.store.get(existing.roomId);
          if (!current) { sendError(ack, 'ROOM_NOT_FOUND'); return; }
          if (current.phase === 'PLAYING') {
            if (!current.game) { sendError(ack, 'UNSPECIFIED_RULE'); return; }
            const seat = current.game.players.find((player) => player.id === userId)?.seat;
            const player = seat === undefined ? undefined : current.game.players[seat];
            if (seat !== undefined && player?.status === 'ACTIVE') {
              const failure = await commitAction(current.roomId, { type: 'LEAVE', seat }, 'LEAVE');
              if (failure) { sendError(ack, failure); return; }
              ok(ack);
              return;
            }
            const successor = current.hostId === userId ? current.members.find((member) => member.userId !== userId && !member.forfeited) : undefined;
            if (current.hostId === userId && !successor) {
              console.error(`UNSPECIFIED_RULE: no host successor for ${current.roomId}`);
              sendError(ack, 'UNSPECIFIED_RULE');
              return;
            }
            const updated = await options.store.update(current.roomId, (record) => ({ ...record,
              members: record.members.map((member) => member.userId === userId ? { ...member, connected: false, forfeited: true } : member),
              hostId: successor?.userId ?? record.hostId, version: record.version + 1 }));
            roomByUserId.delete(userId);
            leaveUserRoom(userId, updated.roomId);
            ok(ack);
            await emitRoom(updated);
            return;
          }
          let noSuccessor = false;
          const updated = await options.store.update(current.roomId, (record) => {
            const remaining = record.members.filter((member) => member.userId !== userId);
            const successor = record.hostId === userId ? remaining.find((member) => !member.forfeited) : undefined;
            if (record.hostId === userId && remaining.length > 0 && !successor) { noSuccessor = true; return record; }
            return { ...record, members: remaining, hostId: record.hostId === userId ? successor?.userId ?? record.hostId : record.hostId, version: record.version + 1 };
          });
          if (noSuccessor) {
            console.error(`UNSPECIFIED_RULE: no host successor for ${current.roomId}`);
            sendError(ack, 'UNSPECIFIED_RULE');
            return;
          }
          roomByUserId.delete(userId);
          leaveUserRoom(userId, updated.roomId);
          if (updated.members.length === 0) {
            clearTimer(updated.roomId);
            await options.store.delete(updated.roomId);
          }
          ok(ack);
          if (updated.members.length > 0) await emitRoom(updated);
        });
      }).catch(() => sendError(ack, 'UNSPECIFIED_RULE'));
    });

    socket.on('room:start', (...args: unknown[]) => {
      const ack = emptyPayloadAck(args);
      if (!ack) return;
      void (async () => {
        const existing = await roomError(userId, ack);
        if (!existing) return;
        await withRoomLock(existing.roomId, async () => {
          const current = await options.store.get(existing.roomId);
          if (!current) { sendError(ack, 'ROOM_NOT_FOUND'); return; }
          const isPreviousWinner = current.phase === 'FINISHED' && current.lastWinnerUserId === userId;
          if (current.hostId !== userId && !isPreviousWinner) { sendError(ack, 'NOT_HOST'); return; }
          if (current.phase === 'PLAYING') { sendError(ack, 'GAME_ALREADY_STARTED'); return; }
          const connected = current.members.filter((member) => member.connected && !member.forfeited);
          if (connected.length !== current.members.length) {
            const removed = current.members.filter((member) => !member.connected || member.forfeited);
            const pruned = await options.store.update(current.roomId, (record) => ({ ...record, members: record.members.filter((member) => member.connected && !member.forfeited), version: record.version + 1 }));
            for (const member of removed) roomByUserId.delete(member.userId);
            for (const member of removed) leaveUserRoom(member.userId, current.roomId);
            await emitRoom(pruned);
            current.members = pruned.members;
            current.version = pruned.version;
          }
          if (current.members.length < 2) { sendError(ack, 'NOT_ENOUGH_PLAYERS'); return; }
          const players = current.members.map((member) => member.userId);
          const priorWinnerSeat = current.lastWinnerUserId ? players.indexOf(current.lastWinnerUserId) : -1;
          const starterSeat = priorWinnerSeat >= 0 ? priorWinnerSeat : Math.floor(validRandom(rng) * players.length);
          const gameId = idGenerator();
          const game = createGame({ players: players.length, cardsPerPlayer: current.config.cardsPerPlayer, drawCap: current.config.drawCap, turnSeconds: 15 }, players, starterSeat, rng, now());
          const escrow = await options.wallet.escrowGame({ gameId, roomId: current.roomId, userIds: players, buyIn: current.config.buyIn });
          if (!escrow.ok) {
            if (escrow.error.code === 'INSUFFICIENT_FUNDS') sendInsufficientFunds(ack, escrow.error.userIds);
            else sendError(ack, escrow.error.code);
            return;
          }
          let failure: ServerError | null = null;
          let started: RoomRecord | null = null;
          let saved: RoomRecord;
          try {
            saved = await options.store.update(current.roomId, (record) => {
            if (record.version !== current.version) { failure = 'CONFLICT'; return record; }
            if (record.phase === 'PLAYING') { failure = 'GAME_ALREADY_STARTED'; return record; }
            started = { ...record, phase: 'PLAYING', game, gameId, pot: escrow.pot, settlement: 'NONE', version: record.version + 1 };
            return started;
            });
          } catch (error) {
            const roomNow = await options.store.get(current.roomId);
            if (roomNow?.gameId !== gameId) await options.wallet.refundGame(gameId);
            throw error;
          }
          if (failure || !started) {
            const roomNow = await options.store.get(existing.roomId);
            if (roomNow?.gameId !== gameId) await options.wallet.refundGame(gameId);
            sendError(ack, failure ?? 'UNSPECIFIED_RULE');
            return;
          }
          ok(ack);
          await emitRoom(saved);
          armTimer(saved);
          await emitGameViews(saved);
          for (const member of saved.members) {
            const balance = escrow.balances[member.userId];
            if (balance !== undefined) for (const socketId of socketsByUser.get(member.userId) ?? []) io.to(socketId).emit('wallet:balance', { balance });
          }
        });
      })().catch(() => sendError(ack, 'UNSPECIFIED_RULE'));
    });

    const handleGameAction = (actionFactory: (seat: number) => Parameters<typeof applyAction>[1], ack: Ack): void => {
      void (async () => {
        const existing = await roomError(userId, ack);
        if (!existing) return;
        await withRoomLock(existing.roomId, async () => {
          const record = await options.store.get(existing.roomId);
          const seat = record?.game?.players.find((player) => player.id === userId)?.seat;
          if (seat === undefined) { sendError(ack, 'NOT_IN_ROOM'); return; }
          const failure = await commitAction(existing.roomId, actionFactory(seat), 'PLAYER');
          if (failure) { sendError(ack, failure); return; }
          ok(ack);
        });
      })().catch(() => sendError(ack, 'UNSPECIFIED_RULE'));
    };

    socket.on('game:play', (payload, ack) => {
      const parsed = playPayload.safeParse(payload);
      if (!parsed.success) { sendError(ack, 'INVALID_PAYLOAD'); return; }
      const items = parsed.data.items as PlayItem[];
      handleGameAction((seat) => ({ type: 'PLAY', seat, items }), ack);
    });
    socket.on('game:draw', (...args: unknown[]) => {
      const ack = emptyPayloadAck(args);
      if (ack) handleGameAction((seat) => ({ type: 'DRAW', seat }), ack);
    });
    socket.on('game:kadi', (...args: unknown[]) => {
      const ack = emptyPayloadAck(args);
      if (ack) handleGameAction((seat) => ({ type: 'CALL_KADI', seat }), ack);
    });

    socket.on('game:sync', (...args: unknown[]) => {
      const ack = emptyPayloadAck(args);
      if (!ack) return;
      void findMemberRoom(userId).then(async (record) => {
        if (!record) { sendError(ack, 'NOT_IN_ROOM'); return; }
        socket.emit('room:state', publicRoomState(record, await options.wallet.getRoomPoints(record.roomId)));
        const seat = record.game?.players.find((player) => player.id === userId)?.seat;
        if (record.game && seat !== undefined) socket.emit('game:state', { ...viewFor(record.game, seat), legalCardIds: record.phase === 'PLAYING' && record.game.current === seat ? legalCardIds(record.game, seat) : [] });
        ok(ack);
      }).catch(() => sendError(ack, 'UNSPECIFIED_RULE'));
    });

    socket.on('wallet:get', (...args: unknown[]) => {
      const ack = emptyPayloadAck(args);
      if (!ack) return;
      void options.wallet.getBalance(userId).then((balance) => ok(ack, { balance })).catch(() => sendError(ack, 'UNSPECIFIED_RULE'));
    });

    socket.on('disconnect', () => {
      const userSocketSet = socketsByUser.get(userId);
      userSocketSet?.delete(socket.id);
      if (userSocketSet?.size === 0) socketsByUser.delete(userId);
      if (userSocketSet?.size) return;
      void withUserLock(userId, () => updateConnection(userId, false)).catch((error: unknown) => {
        console.error('Unable to update connection state after disconnect', error);
      });
    });
  });

  return {
    io,
    httpServer,
    listen: async (port, host = '127.0.0.1') => {
      await new Promise<void>((resolve, reject) => {
        httpServer.once('error', reject);
        httpServer.listen(port, host, () => { httpServer.off('error', reject); resolve(); });
      });
    },
    retryPendingSettlements,
    recoverRooms,
    getActiveRoomCode: async (id) => (await findMemberRoom(id))?.code ?? null,
    close: async () => {
      for (const roomId of [...timersByRoom.keys()]) clearTimer(roomId);
      await new Promise<void>((resolve) => io.close(() => resolve()));
    },
  };
}
