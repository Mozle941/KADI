import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Event, GameState, Action } from '@street/engine';
import type { Level } from '@street/bots';

export const OFFLINE_SAVE_KEY = 'street.offline.active.v1';
export type OfflineSave = {
  version: 1;
  savedAt: number;
  seed: number;
  level: Level;
  botCount: number;
  cardsPerPlayer: number;
  drawCap: number;
  state: GameState;
  events: Event[];
  actionLog: Action[];
  engineRngState: number;
  botRngStates: number[];
  botMemory: Array<{ kadiCalled: boolean } | null>;
};
export type KeyValueStorage = { getItem(key: string): Promise<string | null>; setItem(key: string, value: string): Promise<void>; removeItem(key: string): Promise<void> };

function isSave(value: unknown): value is OfflineSave {
  if (typeof value !== 'object' || value === null) return false;
  const candidate = value as Partial<OfflineSave>;
  return candidate.version === 1 && Number.isFinite(candidate.savedAt) && Number.isInteger(candidate.seed) &&
    ['BEGINNER', 'INTERMEDIATE', 'EXPERT'].includes(String(candidate.level)) && Number.isInteger(candidate.botCount) &&
    Number.isInteger(candidate.cardsPerPlayer) && Number.isInteger(candidate.drawCap) &&
    typeof candidate.state === 'object' && candidate.state !== null && Array.isArray(candidate.state.players) &&
    Array.isArray(candidate.state.drawPile) && Array.isArray(candidate.state.discard) && Array.isArray(candidate.events) &&
    Array.isArray(candidate.actionLog) && Number.isInteger(candidate.engineRngState) && Array.isArray(candidate.botRngStates) &&
    Array.isArray(candidate.botMemory) && candidate.botRngStates.length === candidate.botCount && candidate.botMemory.length === candidate.botCount + 1;
}

export function createOfflinePersistence(storage: KeyValueStorage) {
  let writes = Promise.resolve();
  return {
    async load(): Promise<OfflineSave | null> {
      const text = await storage.getItem(OFFLINE_SAVE_KEY);
      if (!text) return null;
      try {
        const parsed: unknown = JSON.parse(text);
        if (isSave(parsed)) return parsed;
      } catch {
        // Invalid or partially written saves are discarded instead of blocking offline play.
      }
      await storage.removeItem(OFFLINE_SAVE_KEY);
      return null;
    },
    save(value: OfflineSave): Promise<void> {
      const text = JSON.stringify(value);
      writes = writes.catch(() => undefined).then(() => storage.setItem(OFFLINE_SAVE_KEY, text));
      return writes;
    },
    clear(): Promise<void> {
      writes = writes.catch(() => undefined).then(() => storage.removeItem(OFFLINE_SAVE_KEY));
      return writes;
    },
  };
}

const persistence = createOfflinePersistence(AsyncStorage);
export const loadOfflineSave = persistence.load;
export const saveOfflineSave = persistence.save;
export const clearOfflineSave = persistence.clear;
