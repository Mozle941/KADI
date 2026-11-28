import type { Card, GameView, Pending, Requirement } from '@street/engine';
import { bannerText } from './bannerText';
import { drawEnabled, drawLabel } from './drawEnabled';
import { errorMessage } from './errors';
import { paramPlan } from './paramPlan';
import { clearSelection, toggleSelection } from './selection';

const card = (id: string, rank: Card['rank'], suit: Card['suit'] = 'H'): Card => ({
  id, rank, suit, color: suit === 'H' || suit === 'D' ? 'R' : 'B',
});
const matchView = (requirement: Requirement = { kind: 'MATCH_TOP' }, pending: Pending = null, hand: Card[] = []): Pick<GameView, 'requirement' | 'pending' | 'players' | 'current'> => ({
  requirement, pending, current: 0,
  players: [{ seat: 0, hand, handCount: hand.length, status: 'ACTIVE', timeouts: 0 }],
});

describe('selection helpers', () => {
  it('requires legal cards, adds a legal first card and toggles selected cards off', () => {
    const first = card('4H', '4');
    const illegal = card('9H', '9');
    expect(toggleSelection([], illegal, ['4H'])).toEqual([]);
    expect(toggleSelection([], first, ['4H'])).toEqual([first]);
    expect(toggleSelection([first], first, ['4H'])).toEqual([]);
  });

  it('allows non-Aces to build a sequence, but does not allow an Ace after other cards', () => {
    const first = card('4H', '4');
    const next = card('5H', '5');
    const unmarkedChainCard = card('6D', '6');
    const ace = card('AH', 'A');
    expect(toggleSelection([first], next, ['4H', '5H', 'AH'])).toEqual([first, next]);
    expect(toggleSelection([first], unmarkedChainCard, ['4H'])).toEqual([first, unmarkedChainCard]);
    expect(toggleSelection([first, next], ace, ['4H', '5H', 'AH'])).toEqual([ace]);
  });

  it('allows an Ace as first card, subsequent cards replace it, and clearing returns empty selection', () => {
    const ace = card('AH', 'A');
    const other = card('6H', '6');
    expect(toggleSelection([], ace, ['AH', '6H'])).toEqual([ace]);
    expect(toggleSelection([ace], other, ['AH', '6H'])).toEqual([ace, other]);
    expect(clearSelection()).toEqual([]);
  });
});

describe('draw helpers', () => {
  it('allows drawing with a legal card and during all pending effects', () => {
    expect(drawEnabled(null, ['4H'])).toBe(true);
    expect(drawEnabled(null, [])).toBe(true);
    expect(drawEnabled({ kind: 'DRAW', total: 5 }, ['4H'])).toBe(true);
    expect(drawEnabled({ kind: 'ANSWER', suit: 'D' }, ['4H'])).toBe(true);
  });

  it('labels penalty, answer, and ordinary draws', () => {
    expect(drawLabel({ kind: 'DRAW', total: 7 })).toBe('Draw 7');
    expect(drawLabel({ kind: 'ANSWER', suit: 'S' })).toBe('Draw 1');
    expect(drawLabel(null)).toBe('Draw 1');
  });
});

describe('bannerText', () => {
  it('returns requirement first and includes pending text when present', () => {
    expect(bannerText({ kind: 'MATCH_TOP' }, null)).toEqual(['Match suit or rank of the top card']);
    expect(bannerText({ kind: 'SUIT', suit: 'D' }, { kind: 'DRAW', total: 3 })).toEqual(['Play a diamond', 'Penalty: draw 3 or counter']);
    expect(bannerText({ kind: 'COLOR', color: 'B' }, { kind: 'ANSWER', suit: 'C' })).toEqual(['Play a black card', 'Answer with a 4-7 of clubs or draw 1']);
  });

  it('formats full, partial, and empty requests with readable suits', () => {
    expect(bannerText({ kind: 'REQUEST', suit: 'S', rank: 'Q' }, null)).toEqual(['Requested: Q of spades']);
    expect(bannerText({ kind: 'REQUEST', suit: 'H', rank: null }, null)).toEqual(['Requested: any hearts']);
    expect(bannerText({ kind: 'REQUEST', suit: null, rank: '7' }, null)).toEqual(['Requested: any 7']);
    expect(bannerText({ kind: 'REQUEST', suit: null, rank: null }, null)).toEqual(['Requested: any card']);
  });
});

describe('paramPlan', () => {
  it('does not request parameters for non-Aces or an Ace cancelling a draw', () => {
    expect(paramPlan(card('4H', '4'), matchView())).toEqual({ kind: 'none' });
    expect(paramPlan(card('AH', 'A'), matchView({ kind: 'MATCH_TOP' }, { kind: 'DRAW', total: 2 }))).toEqual({ kind: 'none' });
  });

  it('requests suits for ordinary non-spades Aces and limits Ace of Spades requests to held Normal cards', () => {
    expect(paramPlan(card('AH', 'A'), matchView())).toEqual({ kind: 'chooseSuit' });
    expect(paramPlan(card('AS', 'A', 'S'), matchView({ kind: 'MATCH_TOP' }, null, [card('4D', '4', 'D'), card('9S', '9', 'S'), card('KH', 'K')]))).toEqual({ kind: 'chooseRequest', suits: ['D', 'S'] });
    expect(paramPlan(card('AS', 'A', 'S'), matchView({ kind: 'REQUEST', suit: 'D', rank: '7' }, null, [card('10C', '10', 'C')]))).toEqual({ kind: 'chooseRequest', suits: ['C'] });
  });

  it('offers cancellation of whichever REQUEST parts remain, and falls back to suit when both are absent', () => {
    expect(paramPlan(card('AH', 'A'), matchView({ kind: 'REQUEST', suit: 'C', rank: '8' }))).toEqual({ kind: 'chooseCancelPart', parts: ['SUIT', 'RANK'] });
    expect(paramPlan(card('AH', 'A'), matchView({ kind: 'REQUEST', suit: null, rank: '8' }))).toEqual({ kind: 'chooseCancelPart', parts: ['RANK'] });
    expect(paramPlan(card('AH', 'A'), matchView({ kind: 'REQUEST', suit: null, rank: null }))).toEqual({ kind: 'chooseSuit' });
  });
});

describe('errorMessage', () => {
  it('maps every documented code and uses the exact generic fallback for unknown values', () => {
    const expected: Record<string, string> = {
      NOT_YOUR_TURN: "It's not your turn.",
      CARD_NOT_IN_HAND: 'That card is no longer in your hand.',
      ILLEGAL_PLAY: 'That card cannot be played here.',
      MISSING_PARAM: 'Choose the required card option to continue.',
      FINISH_NOT_ALLOWED: 'You cannot finish with that play.',
      KADI_WINDOW_CLOSED: 'The Kadi call window has closed.',
      TIMEOUT_NOT_DUE: 'Your turn has not timed out yet.',
      GAME_FINISHED: 'This game has already finished.',
      UNSPECIFIED_RULE: 'That action is not allowed by the game rules.',
      UNAUTHENTICATED: 'Your session expired. Sign in again.',
      INVALID_PAYLOAD: 'Check the information and try again.',
      ROOM_NOT_FOUND: 'That room could not be found.',
      ROOM_FULL: 'That room is full.',
      ALREADY_IN_ROOM: 'You are already in a room.',
      NOT_IN_ROOM: 'You are not in a room.',
      NOT_HOST: 'Only the host can do that.',
      NOT_ENOUGH_PLAYERS: 'At least two players are needed to start.',
      GAME_ALREADY_STARTED: 'This game has already started.',
      INSUFFICIENT_FUNDS: 'Some players do not have enough coins for the buy-in.',
      PROFILE_INCOMPLETE: 'Complete your profile before joining a room.',
      RATE_LIMITED: 'Please wait a moment before trying again.',
      INVALID_AMOUNT: 'Enter a valid coin amount.',
      CONFLICT: 'This action conflicts with a recent change. Try again.',
    };
    for (const [code, message] of Object.entries(expected)) expect(errorMessage(code)).toBe(message);
    expect(errorMessage('FUTURE_UNKNOWN_CODE')).toBe('Something went wrong. Try again.');
  });
});
