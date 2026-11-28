import { initialStreetState, reduceStreetState, type GameData, type StreetState } from './store';
import type { RoomState } from '../protocol';

const room = (code: string): RoomState => ({
  code,
  hostId: 'host',
  config: { maxPlayers: 4, cardsPerPlayer: 3, drawCap: 5, buyIn: 200 },
  members: [],
  phase: 'PLAYING',
});
const game = (current: number, legalCardIds: string[]): GameData => ({
  players: [], topCard: { id: '4H', rank: '4', suit: 'H', color: 'R' }, requirement: { kind: 'MATCH_TOP' },
  drawPileCount: 24, discardCount: 1, pending: null, direction: 1, current, deadline: 123, phase: 'PLAYING', winnerSeat: null, legalCardIds,
});

describe('reduceStreetState', () => {
  it('replaces game data on game:state rather than retaining omitted values', () => {
    const oldGame = { ...game(1, ['old']), extra: 'stale' } as GameData & { extra: string };
    const state = { ...initialStreetState, game: oldGame } as StreetState;
    const next = reduceStreetState(state, { type: 'game:state', game: game(2, ['new']) });
    expect(next.game).toEqual(game(2, ['new']));
    expect(next.game).not.toHaveProperty('extra');
  });

  it('replaces both room and game on reconnect', () => {
    const state: StreetState = { ...initialStreetState, room: room('OLD'), game: game(0, ['stale']) };
    const replacementRoom = room('NEW');
    const replacementGame = game(2, ['fresh']);
    const next = reduceStreetState(state, { type: 'reconnect', serverState: { room: replacementRoom, game: replacementGame } });
    expect(next.room).toBe(replacementRoom);
    expect(next.game).toBe(replacementGame);
    expect(next.connected).toBe(true);
  });

  it('wallet:balance changes balance only', () => {
    const state: StreetState = {
      ...initialStreetState, profile: { userId: 'u1', displayName: 'Player' }, balance: 25, room: room('ROOM'),
      game: game(0, ['one']), events: [{ type: 'KADI_CALLED', seat: 0 }],
      gameOver: { winnerSeat: 0, winnerUserId: 'u1', pot: 10, settlement: 'PENDING' }, connected: true,
      error: { code: 'OLD', message: 'old error' },
    };
    const next = reduceStreetState(state, { type: 'wallet:balance', balance: 75 });
    expect(next.balance).toBe(75);
    expect({ ...next, balance: state.balance }).toEqual(state);
  });
});
