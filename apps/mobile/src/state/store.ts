import { create } from 'zustand';
import type { Event as EngineEvent } from '@street/engine';
import type { GameStatePayload, RoomState, GameOverPayload } from '../protocol';

export type UserProfile = { userId: string; displayName: string | null };
export type GameData = GameStatePayload;
export type GameOverData = GameOverPayload;
export type StreetError = { code: string; message: string };

export type StreetState = {
  profile: UserProfile | null;
  balance: number | null;
  room: RoomState | null;
  game: GameData | null;
  events: EngineEvent[];
  gameOver: GameOverData | null;
  connected: boolean;
  error: StreetError | null;
};

export type StreetAction =
  | { type: 'profile:load'; profile: UserProfile | null }
  | { type: 'room:state'; room: RoomState }
  | { type: 'game:state'; game: GameData }
  | { type: 'reconnect'; serverState: { room: RoomState | null; game: GameData | null } }
  | { type: 'game:events'; events: EngineEvent[] }
  | { type: 'game:over'; data: GameOverData }
  | { type: 'wallet:balance'; balance: number }
  | { type: 'connectivity'; connected: boolean }
  | { type: 'error'; error: StreetError | null }
  | { type: 'reset' };

export const initialStreetState: StreetState = {
  profile: null,
  balance: null,
  room: null,
  game: null,
  events: [],
  gameOver: null,
  connected: false,
  error: null,
};

export function reduceStreetState(state: StreetState, action: StreetAction): StreetState {
  switch (action.type) {
    case 'profile:load': return { ...state, profile: action.profile, error: null };
    case 'room:state': return { ...state, room: action.room };
    case 'game:state': return { ...state, game: action.game, gameOver: null };
    case 'reconnect': return { ...state, room: action.serverState.room, game: action.serverState.game, events: [], gameOver: null, connected: true, error: null };
    case 'game:events': return { ...state, events: action.events };
    case 'game:over': return { ...state, gameOver: action.data };
    case 'wallet:balance': return { ...state, balance: action.balance };
    case 'connectivity': return { ...state, connected: action.connected };
    case 'error': return { ...state, error: action.error };
    case 'reset': return { ...initialStreetState };
  }
}

export type StreetStore = StreetState & { dispatch: (action: StreetAction) => void };
export const useStreetStore = create<StreetStore>((set) => ({
  ...initialStreetState,
  dispatch: (action) => set((state) => reduceStreetState(state, action)),
}));
