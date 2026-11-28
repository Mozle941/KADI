jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));

import { createOfflinePersistence, OFFLINE_SAVE_KEY, type KeyValueStorage, type OfflineSave } from './persistence';
import { createRandomStream } from './random';

class MemoryStorage implements KeyValueStorage {
  values = new Map<string, string>();
  async getItem(key: string): Promise<string | null> { return this.values.get(key) ?? null; }
  async setItem(key: string, value: string): Promise<void> { this.values.set(key, value); }
  async removeItem(key: string): Promise<void> { this.values.delete(key); }
}

const sampleSave = (seed: number): OfflineSave => ({
  version: 1, savedAt: 123, seed, level: 'BEGINNER', botCount: 1, cardsPerPlayer: 5, drawCap: 10,
  state: { players: [], drawPile: [], discard: [], direction: 1, current: 0, deadline: 0, drawCap: 10, requirement: { kind: 'MATCH_TOP' }, pending: null, phase: 'PLAYING', winnerSeat: null, skips: 0, kadiWindow: null },
  events: [], actionLog: [], engineRngState: 99, botRngStates: [42], botMemory: [null, { kadiCalled: false }],
});

describe('offline persistence', () => {
  it('round-trips a saved session and orders rapid writes', async () => {
    const storage = new MemoryStorage();
    const persistence = createOfflinePersistence(storage);
    await Promise.all([persistence.save(sampleSave(1)), persistence.save(sampleSave(2))]);
    await expect(persistence.load()).resolves.toMatchObject({ seed: 2, botRngStates: [42] });
  });

  it('clears corrupt or unsupported saves rather than blocking offline play', async () => {
    const storage = new MemoryStorage();
    storage.values.set(OFFLINE_SAVE_KEY, '{broken');
    const persistence = createOfflinePersistence(storage);
    await expect(persistence.load()).resolves.toBeNull();
    expect(storage.values.has(OFFLINE_SAVE_KEY)).toBe(false);
    storage.values.set(OFFLINE_SAVE_KEY, JSON.stringify({ ...sampleSave(3), version: 2 }));
    await expect(persistence.load()).resolves.toBeNull();
    expect(storage.values.has(OFFLINE_SAVE_KEY)).toBe(false);
  });

  it('restores the deterministic random stream at the exact next value', () => {
    const original = createRandomStream(0x12345678);
    original.next();
    original.next();
    const restored = createRandomStream(original.state);
    expect(restored.next()).toBe(original.next());
  });
});
