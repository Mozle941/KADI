import type { Action, EngineError, Event, GameState, GameView } from '@street/engine';

export type RoomConfig = { maxPlayers: number; cardsPerPlayer: number; drawCap: number; buyIn: number };
export type Member = { userId: string; displayName: string; connected: boolean; forfeited?: boolean };
export type RoomPhase = 'LOBBY' | 'PLAYING' | 'FINISHED';
export type SettlementStatus = 'NONE' | 'PENDING' | 'DONE' | 'REFUND_PENDING' | 'REFUNDED';
export type RoomRecord = {
  roomId: string;
  code: string;
  hostId: string;
  config: RoomConfig;
  members: Member[];
  phase: RoomPhase;
  game: GameState | null;
  gameId: string | null;
  pot: number | null;
  settlement: SettlementStatus;
  lastWinnerUserId: string | null;
  version: number;
};
export type RoomInfo = { code: string; config: RoomConfig; memberCount: number };
export type PublicMember = { userId: string; displayName: string; seat: number | null; connected: boolean; points: number };
export type PublicRoomState = { code: string; hostId: string; config: RoomConfig; members: PublicMember[]; phase: RoomPhase };
export type GameStatePayload = GameView & { legalCardIds: string[] };
export type ServerError = 'UNAUTHENTICATED' | 'INVALID_PAYLOAD' | 'PROFILE_INCOMPLETE' | 'RATE_LIMITED' | 'ROOM_NOT_FOUND' | 'ROOM_FULL' | 'ALREADY_IN_ROOM' | 'NOT_IN_ROOM' | 'NOT_HOST' | 'NOT_ENOUGH_PLAYERS' | 'GAME_ALREADY_STARTED' | 'INSUFFICIENT_FUNDS' | 'INVALID_AMOUNT' | 'CONFLICT' | 'GAME_NOT_FOUND' | 'WINNER_NOT_IN_GAME' | EngineError;
export type AckResult = { ok: true; data?: unknown } | { ok: false; error: { code: ServerError; message: string; userIds?: string[] } };
export type Ack = (result: AckResult) => void;
export type AuthIdentity = { userId: string; displayName: string | null };
export interface AuthVerifier { verify(token: string): Promise<AuthIdentity> }
export type UserProfile = { userId: string; displayName: string };
export interface UserStore {
  get(userId: string): Promise<UserProfile | null>;
  upsertDisplayName(userId: string, displayName: string): Promise<UserProfile>;
}
export interface RoomStore {
  create(record: RoomRecord): Promise<void>;
  getByCode(code: string): Promise<RoomRecord | null>;
  get(roomId: string): Promise<RoomRecord | null>;
  update(roomId: string, fn: (record: RoomRecord) => RoomRecord): Promise<RoomRecord>;
  getAll(): Promise<RoomRecord[]>;
  listActive(): Promise<RoomRecord[]>;
  delete(roomId: string): Promise<void>;
}
export type ServerEventPayloads = {
  'room:state': PublicRoomState;
  'game:state': GameStatePayload;
  'game:events': Event[];
  'game:over': { winnerSeat: number | null; winnerUserId: string | null; pot: number; settlement: 'DONE' | 'PENDING' | 'REFUNDED' };
  'wallet:balance': { balance: number };
};
export type GameAction = Extract<Action, { type: 'PLAY' | 'DRAW' | 'CALL_KADI' }>;
