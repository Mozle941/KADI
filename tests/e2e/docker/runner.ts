import { execFile as execFileCallback } from 'node:child_process';
import { promisify } from 'node:util';
import { io, type Socket } from 'socket.io-client';
import type { GameStatePayload, RoomRecord, ServerEventPayloads } from '../../../apps/server/src/types.js';
import type { Card, Suit } from '@street/engine';

const execFile = promisify(execFileCallback);
const root = new URL('../../../', import.meta.url).pathname.replace(/\/$/, '');
const composeFile = process.env.E2E_COMPOSE_FILE ?? `${root}/compose.e2e.yml`;
const compose = ['compose', '-f', composeFile];
const baseUrl = process.env.E2E_BASE_URL ?? 'http://127.0.0.1:3000';
const buyIn = 200;
const timeoutMs = 15_000;
const sockets: Socket[] = [];
const userBySocket = new WeakMap<Socket, string>();
const suits: Suit[] = ['H', 'D', 'S', 'C'];

type Ack = { ok: true; data?: unknown } | { ok: false; error: { code: string; message: string; userIds?: string[] } };
type RoomState = ServerEventPayloads['room:state'];
type Over = ServerEventPayloads['game:over'];
type Json = Record<string, unknown>;

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}
function delay(ms: number): Promise<void> { return new Promise((resolve) => setTimeout(resolve, ms)); }
async function command(args: string[]): Promise<string> {
  const { stdout } = await execFile('docker', [...compose, ...args], { cwd: root, maxBuffer: 4 * 1024 * 1024 });
  return stdout.trim();
}
async function token(sub: string): Promise<string> {
  const script = `fetch('http://127.0.0.1:8080/token',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({sub:${JSON.stringify(sub)}})}).then(async r=>{if(!r.ok)throw Error('HTTP '+r.status);console.log(JSON.stringify(await r.json()))})`;
  const response = await command(['exec', '-T', 'jwks-stub', 'node', '-e', script]);
  const body = JSON.parse(response) as { token?: string };
  assert(typeof body.token === 'string', `Token response missing token for ${sub}`);
  return body.token;
}
async function provision(userId: string): Promise<void> {
  const response = await fetch(`${baseUrl}/me`, {
    method: 'PATCH', headers: { authorization: `Bearer ${await token(userId)}`, 'content-type': 'application/json' },
    body: JSON.stringify({ displayName: `Bot ${userId.slice(-12)}` }),
  });
  assert(response.ok, `Profile setup failed for ${userId}: HTTP ${response.status} ${await response.text()}`);
}
async function waitReady(allowUnavailable = false): Promise<void> {
  const until = Date.now() + 120_000;
  let last = 'no response';
  while (Date.now() < until) {
    try {
      const response = await fetch(`${baseUrl}/health`, { signal: AbortSignal.timeout(2_000) });
      if (response.ok) return;
      last = `HTTP ${response.status}`;
    } catch (error) { last = error instanceof Error ? error.message : String(error); }
    if (!allowUnavailable) await delay(500);
    else await delay(250);
  }
  throw new Error(`Server health did not become ready: ${last}`);
}
async function socket(userId: string): Promise<Socket> {
  const client = io(baseUrl, { auth: { token: await token(userId) }, reconnection: false, transports: ['websocket'], timeout: 10_000 });
  userBySocket.set(client, userId);
  sockets.push(client);
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Socket connection timed out for ${userId}`)), 12_000);
    client.once('connect', () => { clearTimeout(timer); resolve(); });
    client.once('connect_error', (error) => { clearTimeout(timer); reject(error); });
  });
  return client;
}
function ack(client: Socket, event: string, ...payload: unknown[]): Promise<Ack> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${event} acknowledgement timed out`)), 10_000);
    client.emit(event, ...payload, (result: Ack) => { clearTimeout(timer); resolve(result); });
  });
}
async function emitOk(client: Socket, event: string, ...payload: unknown[]): Promise<Extract<Ack, { ok: true }>> {
  const result = await ack(client, event, ...payload);
  assert(result.ok, `${event} rejected: ${JSON.stringify(result)}`);
  return result;
}
function waitEvent<T>(client: Socket, event: string, accept: (value: T) => boolean = () => true, ms = 10_000): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { client.off(event, listener); reject(new Error(`Timed out waiting for ${event}`)); }, ms);
    const listener = (value: T): void => {
      if (!accept(value)) return;
      clearTimeout(timer);
      client.off(event, listener);
      resolve(value);
    };
    client.on(event, listener);
  });
}
async function roomCreate(host: Socket, count: number): Promise<string> {
  const result = await emitOk(host, 'room:create', { maxPlayers: count, cardsPerPlayer: 3, drawCap: 10, buyIn });
  const code = (result.data as { code?: unknown } | undefined)?.code;
  assert(typeof code === 'string', 'room:create did not return a room code');
  return code;
}
async function startRoom(users: string[]): Promise<{ clients: Socket[]; code: string; balances: Record<string, number> }> {
  const clients = await Promise.all(users.map(async (id) => { await provision(id); return socket(id); }));
  const code = await roomCreate(clients[0]!, users.length);
  for (const client of clients.slice(1)) await emitOk(client, 'room:join', { code });
  const balances: Record<string, number> = {};
  for (let index = 0; index < users.length; index += 1) {
    await emitOk(clients[index]!, 'wallet:get');
    balances[users[index]!] = await userBalance(users[index]!);
  }
  await emitOk(clients[0]!, 'room:start');
  return { clients, code, balances };
}
async function sync(client: Socket): Promise<GameStatePayload> {
  const state = waitEvent<GameStatePayload>(client, 'game:state');
  await emitOk(client, 'game:sync');
  return state;
}
function choose<T>(values: readonly T[]): T {
  assert(values.length > 0, 'Cannot choose from an empty list');
  return values[Math.floor(Math.random() * values.length)]!;
}
function parameters(card: Card, state: GameStatePayload): Record<string, unknown> | null {
  if (card.rank !== 'A') return {};
  if (card.suit === 'S') {
    if (state.requirement.kind === 'REQUEST') return null;
    const ranks = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
    return { request: { suit: choose(suits), rank: choose(ranks) } };
  }
  if (state.pending?.kind === 'DRAW') return {};
  if (state.requirement.kind === 'REQUEST') return { cancelPart: state.requirement.suit !== null ? 'SUIT' : 'RANK' };
  return { chosenSuit: choose(suits) };
}
async function playOne(clients: Socket[]): Promise<void> {
  const room = await persistedRoomForUsers(clients.map((client) => userBySocket.get(client)!));
  assert(room.phase === 'PLAYING' && room.game, 'Expected active game');
  const player = room.game.players[room.game.current]!;
  const actor = clients.find((client) => userBySocket.get(client) === player.id);
  assert(actor, `No live socket for current player ${player.id}`);
  const state = await sync(actor);
  const own = state.players.find((candidate) => candidate.seat === state.current);
  assert(own, 'Current player view missing');
  let result: Ack;
  if (state.legalCardIds.length === 0) result = await ack(actor, 'game:draw');
  else {
    const candidates = [...state.legalCardIds].sort(() => Math.random() - 0.5);
    let lastUnspecified: Ack | null = null;
    result = { ok: false, error: { code: 'UNSPECIFIED_RULE', message: 'No candidate action attempted' } };
    for (const cardId of candidates) {
      const card = own.hand.find((candidate) => candidate.id === cardId);
      const params = card ? parameters(card, state) : null;
      if (!card || params === null) continue;
      result = await ack(actor, 'game:play', { items: [{ cardId, ...params }] });
      if (result.ok || result.error.code !== 'UNSPECIFIED_RULE') break;
      lastUnspecified = result;
    }
    if (!result.ok && result.error.code === 'UNSPECIFIED_RULE') {
      result = lastUnspecified ?? result;
      const until = Date.now() + Math.max(0, room.game.deadline - Date.now()) + 2_000;
      while (Date.now() < until) {
        const current = await persistedRoomForUsers(clients.map((client) => userBySocket.get(client)!));
        if (current.phase !== 'PLAYING' || current.game?.current !== player.seat || current.game.deadline !== room.game.deadline) break;
        await delay(100);
      }
      return;
    }
  }
  assert(result.ok, `Action failed for ${player.id}: ${JSON.stringify(result)}`);
  const latest = await persistedRoomForUsers(clients.map((client) => userBySocket.get(client)!));
  assert(latest.game, 'Game disappeared after action');
  const updatedPlayer = latest.game.players.find((candidate) => candidate.id === player.id);
  if (updatedPlayer && latest.game.kadiWindow?.callerSeat === updatedPlayer.seat) {
    const kadi = await ack(actor, 'game:kadi');
    assert(kadi.ok, `game:kadi failed for ${player.id}: ${JSON.stringify(kadi)}`);
  }
}
async function persistedRoomForUsers(users: string[]): Promise<RoomRecord> {
  const roomId = `room:${await findRoomId(users[0]!)}`;
  const raw = await command(['exec', '-T', 'redis', 'redis-cli', '--raw', 'GET', roomId]);
  assert(raw.length > 0, `RedisRoomStore has no persisted record for ${users[0]}`);
  return JSON.parse(raw) as RoomRecord;
}
async function findRoomId(userId: string): Promise<string> {
  return command(['exec', '-T', 'redis', 'redis-cli', '--raw', 'GET', `roomuser:${userId}`]);
}
async function userBalance(userId: string): Promise<number> {
  const sql = `SELECT balance FROM wallets WHERE user_id = '${userId.replaceAll("'", "''")}'`;
  const value = await command(['exec', '-T', 'postgres', 'psql', '-U', 'street', '-d', 'street_test', '-Atc', sql]);
  assert(value !== '', `No Postgres wallet for ${userId}`);
  return Number(value);
}
async function assertPayout(gameId: string, users: string[], pot: number, winner: string, before: Record<string, number>): Promise<void> {
  const sql = `SELECT type || ':' || user_id || ':' || amount FROM ledger_entries WHERE game_id = '${gameId.replaceAll("'", "''")}' ORDER BY type, user_id`;
  const lines = (await command(['exec', '-T', 'postgres', 'psql', '-U', 'street', '-d', 'street_test', '-Atc', sql])).split('\n').filter(Boolean);
  assert(lines.filter((line) => line.startsWith('BUY_IN:')).length === users.length, `Expected ${users.length} buy-in ledger entries, got ${lines.join(',')}`);
  const payouts = lines.filter((line) => line.startsWith('PAYOUT:'));
  assert(payouts.length === 1 && payouts[0] === `PAYOUT:${winner}:${pot}`, `Expected exactly one ${pot} payout to ${winner}, got ${payouts.join(',')}`);
  for (const userId of users) {
    const balance = await userBalance(userId);
    assert(balance === before[userId]! - buyIn + (userId === winner ? pot : 0), `Balance mismatch ${userId}: before=${before[userId]} after=${balance}`);
  }
}
async function makeRoomAndStart(count: number, label: string): Promise<{ users: string[]; clients: Socket[]; code: string; balances: Record<string, number> }> {
  const nonce = `${Date.now()}-${Math.floor(Math.random() * 1e9)}`;
  const users = Array.from({ length: count }, (_, index) => `docker-${label}-${nonce}-${index + 1}`);
  const { clients, code, balances } = await startRoom(users);
  return { users, clients, code, balances };
}
async function fullGameAndWithinTurnReconnect(): Promise<void> {
  const { users, clients, balances } = await makeRoomAndStart(2, 'two');
  const overNotices = new Map(users.map((userId) => [userId, 0]));
  for (const client of clients) client.on('game:over', () => {
    const userId = userBySocket.get(client)!;
    overNotices.set(userId, (overNotices.get(userId) ?? 0) + 1);
  });
  const roomBefore = await persistedRoomForUsers(users);
  assert(roomBefore.game, 'Game missing after start');
  const actorId = roomBefore.game.players[roomBefore.game.current]!.id;
  const actorIndex = users.indexOf(actorId);
  const originalHand = roomBefore.game.players[roomBefore.game.current]!.hand.map((card) => card.id).sort().join(',');
  clients[actorIndex]!.disconnect();
  clients.splice(actorIndex, 1);
  const replacement = await socket(actorId);
  replacement.on('game:over', () => { overNotices.set(actorId, (overNotices.get(actorId) ?? 0) + 1); });
  clients.splice(actorIndex, 0, replacement);
  const resumed = await sync(replacement);
  const resumedRoom = await persistedRoomForUsers(users);
  const currentSeat = resumedRoom.game!.players.find((player) => player.id === actorId)!.seat;
  const resumedHand = resumed.players.find((player) => player.seat === currentSeat)!.hand.map((card) => card.id).sort().join(',');
  assert(resumedHand === originalHand, 'Within-turn reconnect changed the player hand');
  let steps = 0;
  const finished = waitEvent<Over>(clients[0]!, 'game:over', (value) => value.settlement === 'DONE', 180_000);
  while ((await persistedRoomForUsers(users)).phase !== 'FINISHED' && steps++ < 2_000) await playOne(clients);
  assert(steps < 2_000, 'Two-player game exceeded 2,000 actions');
  const over = await finished;
  assert(over.winnerUserId !== null && over.pot === 2 * buyIn, 'Unexpected two-player game settlement');
  await delay(100);
  assert([...overNotices.values()].every((count) => count === 1), `Expected exactly one game:over per participant, got ${JSON.stringify([...overNotices])}`);
  const finalRoom = await persistedRoomForUsers(users);
  await assertPayout(finalRoom.gameId!, users, 2 * buyIn, over.winnerUserId, balances);
  console.log('PASS: 2-player game, within-turn reconnect, single payout');
}
async function crashRecovery(): Promise<void> {
  const { users, clients, balances } = await makeRoomAndStart(3, 'crash');
  await playOne(clients);
  const initial = await persistedRoomForUsers(users);
  assert(initial.phase === 'PLAYING' && initial.game && initial.gameId, 'Crash test did not reach active midgame');
  const turnSeat = initial.game.current;
  const turnPlayer = initial.game.players[turnSeat]!;
  const expectedTimeouts = turnPlayer.timeouts + 1;
  const deadline = initial.game.deadline;
  const killedAt = Date.now();
  await command(['kill', 'server']);
  await delay(Math.max(0, deadline - Date.now()) + 200);
  assert(Date.now() - killedAt >= timeoutMs - 500, 'Did not wait through the actual 15-second game timer');
  await command(['start', 'server']);
  await waitReady();
  const recovered = await eventuallyRoom(users, (record) => record.members.every((member) => !member.connected)
    && record.game !== null
    && record.game.players.reduce((sum, player) => sum + player.timeouts, 0) === initial.game!.players.reduce((sum, player) => sum + player.timeouts, 0) + 1);
  assert(recovered.phase === 'PLAYING' && recovered.game, 'Restart did not preserve the active PLAYING game');
  assert(recovered.gameId === initial.gameId && recovered.pot === 3 * buyIn, "Restart changed the game's escrow identity or pot");
  const escrowStatus = await command(['exec', '-T', 'postgres', 'psql', '-U', 'street', '-d', 'street_test', '-Atc', `SELECT status FROM games WHERE game_id = '${initial.gameId.replaceAll("'", "''")}'`]);
  assert(escrowStatus === 'ESCROWED', `Expected recovered game's escrow to remain ESCROWED, got ${escrowStatus}`);
  assert(recovered.members.every((member) => member.connected === false), `Members were not all disconnected immediately after recovery: ${JSON.stringify(recovered.members)}`);
  const timedOut = recovered.game.players[turnSeat]!;
  assert(timedOut.timeouts === expectedTimeouts, `Expected exactly one overdue TIMEOUT for seat ${turnSeat}, before=${turnPlayer.timeouts} after=${timedOut.timeouts}`);
  const timeoutTotalBefore = initial.game.players.reduce((sum, player) => sum + player.timeouts, 0);
  const timeoutTotalAfter = recovered.game.players.reduce((sum, player) => sum + player.timeouts, 0);
  assert(timeoutTotalAfter === timeoutTotalBefore + 1, `Expected one persisted TIMEOUT total, before=${timeoutTotalBefore} after=${timeoutTotalAfter}`);
  const newClients: Socket[] = [];
  for (const userId of users) {
    const client = await socket(userId);
    userBySocket.set(client, userId);
    newClients.push(client);
  }
  clients.push(...newClients);
  const allReconnected = await eventuallyRoom(users, (record) => record.members.every((member) => member.connected));
  assert(allReconnected.game?.players.reduce((sum, player) => sum + player.timeouts, 0) === timeoutTotalAfter, 'Reconnect caused an additional timeout');
  const overPromise = waitEvent<Over>(newClients[0]!, 'game:over', (value) => value.settlement === 'DONE', 180_000);
  let steps = 0;
  while ((await persistedRoomForUsers(users)).phase !== 'FINISHED' && steps++ < 2_000) await playOne(newClients);
  assert(steps < 2_000, 'Crash-recovered three-player game exceeded 2,000 actions');
  const over = await overPromise;
  assert(over.winnerUserId !== null && over.pot === 3 * buyIn, 'Unexpected recovered-game settlement');
  await delay(100);
  const finalRoom = await persistedRoomForUsers(users);
  await assertPayout(finalRoom.gameId!, users, 3 * buyIn, over.winnerUserId, balances);
  console.log('PASS: crash recovery, persisted disconnected members, one overdue TIMEOUT, exactly one payout');
}
async function eventuallyRoom(users: string[], accept: (record: RoomRecord) => boolean): Promise<RoomRecord> {
  const until = Date.now() + 15_000;
  while (Date.now() < until) {
    const record = await persistedRoomForUsers(users);
    if (accept(record)) return record;
    await delay(50);
  }
  throw new Error('Timed out waiting for persisted room condition');
}
async function main(): Promise<void> {
  await waitReady();
  const ready = await fetch(`${baseUrl}/ready`);
  assert(ready.ok && (await ready.json() as Json).status === 'ready', `/ready not ready: HTTP ${ready.status}`);
  await fullGameAndWithinTurnReconnect();
  await crashRecovery();
}
try {
  await main();
} catch (error) {
  console.error('Docker E2E FAILED:', error);
  process.exitCode = 1;
} finally {
  for (const client of sockets) client.disconnect();
}
