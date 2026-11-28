import type { Event as EngineEvent, GameView, PlayItem, Suit, Rank } from '@street/engine';

export type RoomConfig = { maxPlayers: number; cardsPerPlayer: number; drawCap: number; buyIn: number };
export type RoomMember = { userId: string; displayName: string; seat: number | null; connected: boolean; points: number };
export type RoomState = { code: string; hostId: string; config: RoomConfig; members: RoomMember[]; phase: 'LOBBY' | 'PLAYING' | 'FINISHED' };
export type RoomInfo = { code: string; config: RoomConfig; memberCount: number };
export type GameStatePayload = GameView & { legalCardIds: string[] };
export type GameOverPayload = { winnerSeat: number | null; winnerUserId: string | null; pot: number; settlement: 'DONE' | 'PENDING' | 'REFUNDED' };
export type GameEvent = EngineEvent;
export type { PlayItem, Suit, Rank };

export type AckError = { code: string; message: string; userIds?: string[] };
export type AckResult<T = never> = { ok: true; data?: T } | { ok: false; error: AckError };

export type ServerToClientEvents = {
  'room:state': (payload: RoomState) => void;
  'room:sync:error': (payload: { message: string }) => void;
  'game:state': (payload: GameStatePayload) => void;
  'game:events': (payload: GameEvent[]) => void;
  'game:over': (payload: GameOverPayload) => void;
  'wallet:balance': (payload: { balance: number }) => void;
};
export type ClientToServerEvents = {
  'room:create': (payload: RoomConfig, ack: (result: AckResult<{ code: string }>) => void) => void;
  'room:info': (payload: { code: string }, ack: (result: AckResult<RoomInfo>) => void) => void;
  'room:join': (payload: { code: string }, ack: (result: AckResult<{ roomId: string }>) => void) => void;
  'room:leave': (ack: (result: AckResult) => void) => void;
  'room:start': (ack: (result: AckResult) => void) => void;
  'game:play': (payload: { items: PlayItem[] }, ack: (result: AckResult) => void) => void;
  'game:draw': (ack: (result: AckResult) => void) => void;
  'game:kadi': (ack: (result: AckResult) => void) => void;
  'wallet:get': (ack: (result: AckResult<{ balance: number }>) => void) => void;
};

export type EngineView = GameView;
