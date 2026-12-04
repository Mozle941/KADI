import { expect, it } from 'vitest';
import type { Card } from '@street/engine';
import type { GameStatePayload } from '../../../apps/server/src/types.js';
import { parameters } from './action-params.js';

const aceSpades: Card = { id: 'AS', rank: 'A', suit: 'S', color: 'B' };
const fourHearts: Card = { id: '4H', rank: '4', suit: 'H', color: 'R' };
const kingDiamonds: Card = { id: 'KD', rank: 'K', suit: 'D', color: 'R' };

function state(hand: Card[]): GameStatePayload {
  return {
    current: 0,
    requirement: { kind: 'REQUEST', suit: 'H', rank: 'K' },
    pending: null,
    players: [{ seat: 0, hand }],
  } as unknown as GameStatePayload;
}

it('chooses a held normal card for Ace of Spades, even when a request is active', () => {
  expect(parameters(aceSpades, state([aceSpades, fourHearts, kingDiamonds]), () => 0))
    .toEqual({ request: { suit: 'H', rank: '4' } });
});

it('does not offer Ace of Spades when the hand has no requestable normal card', () => {
  expect(parameters(aceSpades, state([aceSpades, kingDiamonds]), () => 0)).toBeNull();
});
