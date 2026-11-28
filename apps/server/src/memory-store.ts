import type { RoomRecord, RoomStore } from './types.js';

const copy = <T>(value: T): T => structuredClone(value);
const indexedMembers = (record: RoomRecord): RoomRecord['members'] => record.members.filter((member) => !member.forfeited);

export class MemoryRoomStore implements RoomStore {
  private readonly records = new Map<string, RoomRecord>();
  private readonly codes = new Map<string, string>();
  private readonly memberships = new Map<string, string>();
  private readonly tails = new Map<string, Promise<void>>();

  async create(record: RoomRecord): Promise<void> {
    if (this.records.has(record.roomId) || this.codes.has(record.code)) throw new Error('ROOM_CODE_CONFLICT');
    if (indexedMembers(record).some((member) => this.memberships.has(member.userId))) throw new Error('ALREADY_IN_ROOM');
    this.records.set(record.roomId, copy(record));
    this.codes.set(record.code, record.roomId);
    for (const member of indexedMembers(record)) this.memberships.set(member.userId, record.roomId);
  }

  async getByCode(code: string): Promise<RoomRecord | null> {
    const roomId = this.codes.get(code);
    return roomId ? this.get(roomId) : null;
  }

  async get(roomId: string): Promise<RoomRecord | null> {
    const record = this.records.get(roomId);
    return record ? copy(record) : null;
  }

  async getAll(): Promise<RoomRecord[]> {
    return [...this.records.values()].map(copy);
  }

  async listActive(): Promise<RoomRecord[]> {
    return [...this.records.values()].filter((record) => record.phase === 'PLAYING').map(copy);
  }

  async delete(roomId: string): Promise<void> {
    const record = this.records.get(roomId);
    if (!record) return;
    this.records.delete(roomId);
    this.codes.delete(record.code);
    for (const member of indexedMembers(record)) this.memberships.delete(member.userId);
  }

  async update(roomId: string, fn: (record: RoomRecord) => RoomRecord): Promise<RoomRecord> {
    const previous = this.tails.get(roomId) ?? Promise.resolve();
    let release: () => void = () => undefined;
    const current = new Promise<void>((resolve) => { release = resolve; });
    const tail = previous.then(() => current);
    this.tails.set(roomId, tail);
    await previous;
    try {
      const existing = this.records.get(roomId);
      if (!existing) throw new Error('ROOM_NOT_FOUND');
      const draft = copy(existing);
      const result = fn(draft);
      if (result === draft) return copy(existing);
      const oldMembers = new Set(indexedMembers(existing).map((member) => member.userId));
      const nextMembers = new Set(indexedMembers(result).map((member) => member.userId));
      for (const userId of nextMembers) {
        const assignedRoom = this.memberships.get(userId);
        if (!oldMembers.has(userId) && assignedRoom && assignedRoom !== roomId) throw new Error('ALREADY_IN_ROOM');
      }
      for (const userId of oldMembers) if (!nextMembers.has(userId)) this.memberships.delete(userId);
      for (const userId of nextMembers) this.memberships.set(userId, roomId);
      const updated = copy(result);
      this.records.set(roomId, updated);
      return copy(updated);
    } finally {
      release();
      if (this.tails.get(roomId) === tail) this.tails.delete(roomId);
    }
  }

  async findByMember(userId: string): Promise<RoomRecord | null> {
    const roomId = this.memberships.get(userId);
    return roomId ? this.get(roomId) : null;
  }
}
