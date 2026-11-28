import { afterEach, describe, expect, it } from 'vitest';
import { Redis } from 'ioredis';
import { MemoryRoomStore } from '../src/memory-store.js';
import { RedisRoomStore } from '../src/redis-store.js';
import type { RoomRecord, RoomStore } from '../src/types.js';

type IndexedRoomStore = RoomStore & { findByMember(id: string): Promise<RoomRecord | null> };
type Harness = { store: IndexedRoomStore; roomId: string; code: string; userId: string; close(): Promise<void> };
const factories: Array<{ name: string; create(): Promise<Harness> }> = [
  {
    name: 'memory',
    async create() {
      const store = new MemoryRoomStore();
      const suffix = `${process.pid}${Date.now()}`.slice(-6).padStart(6, '0');
      return { store, roomId: `room-test-${suffix}`, code: `T${suffix.slice(-5)}`, userId: `user-test-${suffix}`, close: async () => undefined };
    },
  },
];
if (process.env.REDIS_URL) {
  factories.push({
    name: 'redis',
    async create() {
      const redis = new Redis(process.env.REDIS_URL!);
      const store = new RedisRoomStore(redis);
      const suffix = `${process.pid}${Date.now()}`.slice(-6).padStart(6, '0');
      const roomId = `room-test-${suffix}`;
      const code = `R${suffix.slice(-5)}`;
      const userId = `user-test-${suffix}`;
      return {
        store, roomId, code, userId,
        close: async () => { await redis.del(`room:${roomId}`, `roomcode:${code}`, `roomuser:${userId}`, `roomuser:second-user-test-${suffix}`, 'roomuser:another-user'); await redis.srem('room:index', roomId); await redis.srem('rooms:active', roomId); await redis.quit(); },
      };
    },
  });
}

function record(harness: Harness): RoomRecord {
  return {
    roomId: harness.roomId,
    code: harness.code,
    hostId: harness.userId,
    config: { maxPlayers: 3, cardsPerPlayer: 3, drawCap: 5, buyIn: 200 },
    members: [{ userId: harness.userId, displayName: 'Owner', connected: true }],
    phase: 'LOBBY',
    game: null,
    gameId: null,
    pot: null,
    settlement: 'NONE',
    lastWinnerUserId: null,
    version: 1,
  };
}

describe.each(factories)('$name RoomStore', (factory) => {
  let active: Harness | null = null;
  afterEach(async () => { if (active) await active.close(); active = null; });

  it('creates unique rooms, indexes members, and atomically updates member indexes', async () => {
    active = await factory.create();
    const initial = record(active);
    await active.store.create(initial);
    expect(await active.store.getByCode(initial.code)).toMatchObject({ roomId: initial.roomId });
    expect(await active.store.getAll()).toContainEqual(initial);
    expect(await active.store.findByMember(initial.hostId)).toMatchObject({ roomId: initial.roomId });
    const secondId = `second-${active.userId}`;
    await active.store.update(initial.roomId, (current) => ({
      ...current,
      members: [...current.members, { userId: secondId, displayName: 'Second', connected: true }],
      version: current.version + 1,
    }));
    expect(await active.store.findByMember(secondId)).toMatchObject({ roomId: initial.roomId });
    await expect(active.store.update(initial.roomId, (current) => ({
      ...current,
      members: [...current.members, { userId: 'another-user', displayName: 'Duplicate', connected: true }],
      version: current.version + 1,
    }))).resolves.toBeDefined();
    await active.store.update(initial.roomId, (current) => ({
      ...current,
      members: current.members.map((member) => member.userId === secondId ? { ...member, forfeited: true } : member),
      version: current.version + 1,
    }));
    expect((await active.store.get(initial.roomId))?.members).toContainEqual(expect.objectContaining({ userId: secondId, forfeited: true }));
    expect(await active.store.findByMember(secondId)).toBeNull();
    await active.store.update(initial.roomId, (current) => ({ ...current, members: current.members.filter((member) => member.userId !== active!.userId), version: current.version + 1 }));
    expect(await active.store.findByMember(active.userId)).toBeNull();
    expect(await active.store.findByMember(secondId)).toBeNull();
  });

  it('serializes concurrent updates without losing a version increment', async () => {
    active = await factory.create();
    await active.store.create(record(active));
    await Promise.all([
      active.store.update(active.roomId, (current) => ({ ...current, version: current.version + 1 })),
      active.store.update(active.roomId, (current) => ({ ...current, version: current.version + 1 })),
    ]);
    expect((await active.store.get(active.roomId))?.version).toBe(3);
  });

  it('lists only PLAYING rooms and updates the active-room index on phase changes', async () => {
    active = await factory.create();
    const initial = record(active);
    await active.store.create(initial);
    expect(await active.store.listActive()).not.toContainEqual(expect.objectContaining({ roomId: initial.roomId }));

    await active.store.update(initial.roomId, (current) => ({ ...current, phase: 'PLAYING', version: current.version + 1 }));
    expect(await active.store.listActive()).toContainEqual(expect.objectContaining({ roomId: initial.roomId, phase: 'PLAYING' }));

    await active.store.update(initial.roomId, (current) => ({ ...current, phase: 'FINISHED', version: current.version + 1 }));
    expect(await active.store.listActive()).not.toContainEqual(expect.objectContaining({ roomId: initial.roomId }));
  });

  it('deletes empty rooms and releases the code and member indexes', async () => {
    active = await factory.create();
    const initial = record(active);
    await active.store.create(initial);
    const secondId = `second-${active.userId}`;
    await active.store.update(initial.roomId, (current) => ({ ...current, members: [...current.members, { userId: secondId, displayName: 'Second', connected: true }], version: current.version + 1 }));
    await active.store.delete(initial.roomId);
    expect(await active.store.get(initial.roomId)).toBeNull();
    expect(await active.store.getByCode(initial.code)).toBeNull();
    expect(await active.store.findByMember(initial.hostId)).toBeNull();
    expect(await active.store.findByMember(secondId)).toBeNull();
    expect(await active.store.getAll()).not.toContainEqual(initial);
  });
});

if (!process.env.REDIS_URL) describe('Redis RoomStore (not run: REDIS_URL is unset)', () => {
  it.skip('runs the room-store contract against Redis', () => undefined);
});
