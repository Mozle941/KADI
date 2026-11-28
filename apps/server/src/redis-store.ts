import type { Redis as RedisClient } from 'ioredis';
import type { RoomRecord, RoomStore } from './types.js';

const roomKey = (roomId: string): string => `room:${roomId}`;
const codeKey = (code: string): string => `roomcode:${code}`;
const userKey = (userId: string): string => `roomuser:${userId}`;
const roomIndexKey = 'room:index';
const activeRoomsKey = 'rooms:active';
const indexedMembers = (record: RoomRecord): RoomRecord['members'] => record.members.filter((member) => !member.forfeited);

export class RedisRoomStore implements RoomStore {
  constructor(private readonly redis: RedisClient) {}

  async create(record: RoomRecord): Promise<void> {
    const members = indexedMembers(record);
    const keys = [roomKey(record.roomId), codeKey(record.code), ...members.map((member) => userKey(member.userId))];
    const roomKeys = [keys[0]!, keys[1]!, roomIndexKey, activeRoomsKey, ...keys.slice(2)];
    const checkUsers = members.map((_, index) => `if redis.call('EXISTS', KEYS[${index + 5}]) == 1 then return -1 end`).join(';');
    const activeIndex = record.phase === 'PLAYING' ? "redis.call('SADD', KEYS[4], ARGV[2]);" : '';
    const indexUsers = members.map((_, index) => `redis.call('SET', KEYS[${index + 5}], ARGV[3])`).join(';');
    const script = `if redis.call('EXISTS', KEYS[1]) == 1 or redis.call('EXISTS', KEYS[2]) == 1 then return 0 end; ${checkUsers}; redis.call('SET', KEYS[1], ARGV[1]); redis.call('SET', KEYS[2], ARGV[2]); redis.call('SADD', KEYS[3], ARGV[2]); ${activeIndex} ${indexUsers}; return 1`;
    const result = await this.redis.eval(script, roomKeys.length, ...roomKeys, JSON.stringify(record), record.roomId, record.roomId);
    if (result === -1) throw new Error('ALREADY_IN_ROOM');
    if (result !== 1) throw new Error('ROOM_CODE_CONFLICT');
  }

  async getByCode(code: string): Promise<RoomRecord | null> {
    const roomId = await this.redis.get(codeKey(code));
    return roomId ? this.get(roomId) : null;
  }

  async get(roomId: string): Promise<RoomRecord | null> {
    const value = await this.redis.get(roomKey(roomId));
    return value ? JSON.parse(value) as RoomRecord : null;
  }

  async getAll(): Promise<RoomRecord[]> {
    const roomIds = await this.redis.smembers(roomIndexKey);
    if (roomIds.length === 0) return [];
    const records = await this.redis.mget(...roomIds.map(roomKey));
    return records.flatMap((value) => value ? [JSON.parse(value) as RoomRecord] : []);
  }

  async listActive(): Promise<RoomRecord[]> {
    const roomIds = await this.redis.smembers(activeRoomsKey);
    if (roomIds.length === 0) return [];
    const records = await this.redis.mget(...roomIds.map(roomKey));
    return records.flatMap((value) => {
      if (!value) return [];
      const record = JSON.parse(value) as RoomRecord;
      return record.phase === 'PLAYING' ? [record] : [];
    });
  }

  async delete(roomId: string): Promise<void> {
    const keys = [roomKey(roomId), roomIndexKey, activeRoomsKey];
    const script = `local raw = redis.call('GET', KEYS[1]); if not raw then return 0 end; local room = cjson.decode(raw); local codeKey = 'roomcode:' .. room.code; if redis.call('GET', codeKey) == ARGV[1] then redis.call('DEL', codeKey) end; for _, member in ipairs(room.members) do if not member.forfeited then local memberKey = 'roomuser:' .. member.userId; if redis.call('GET', memberKey) == ARGV[1] then redis.call('DEL', memberKey) end end end; redis.call('DEL', KEYS[1]); redis.call('SREM', KEYS[2], ARGV[1]); redis.call('SREM', KEYS[3], ARGV[1]); return 1`;
    await this.redis.eval(script, keys.length, ...keys, roomId);
  }

  async update(roomId: string, fn: (record: RoomRecord) => RoomRecord): Promise<RoomRecord> {
    const key = roomKey(roomId);
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const before = await this.redis.get(key);
      if (!before) throw new Error('ROOM_NOT_FOUND');
      const current = JSON.parse(before) as RoomRecord;
      const next = fn(current);
      if (next === current) return current;
      const previousMembers = new Set(indexedMembers(current).map((member) => member.userId));
      const nextMembers = new Set(indexedMembers(next).map((member) => member.userId));
      const userIds = [...new Set([...previousMembers, ...nextMembers])];
      const changedUserKeys = userIds.map(userKey);
      const client = this.redis.duplicate();
      try {
        await client.watch(key, activeRoomsKey, ...changedUserKeys);
        const currentValue = await client.get(key);
        if (currentValue !== before) { await client.unwatch(); continue; }
        const userValues = changedUserKeys.length ? await client.mget(changedUserKeys) : [];
        for (const [index, userId] of userIds.entries()) {
          const value = userValues[index];
          if (nextMembers.has(userId) && !previousMembers.has(userId) && value && value !== roomId) {
            await client.unwatch();
            throw new Error('ALREADY_IN_ROOM');
          }
        }
        const transaction = client.multi().set(key, JSON.stringify(next));
        if (next.phase === 'PLAYING') transaction.sadd(activeRoomsKey, roomId);
        else transaction.srem(activeRoomsKey, roomId);
        for (let index = 0; index < userIds.length; index += 1) {
          const userId = userIds[index]!;
          if (nextMembers.has(userId)) transaction.set(userKey(userId), roomId);
          else transaction.del(userKey(userId));
        }
        if (await transaction.exec() !== null) return next;
      } finally {
        await client.quit();
      }
    }
    throw new Error('ROOM_UPDATE_CONFLICT');
  }

  async findByMember(userId: string): Promise<RoomRecord | null> {
    const roomId = await this.redis.get(userKey(userId));
    return roomId ? this.get(roomId) : null;
  }
}
