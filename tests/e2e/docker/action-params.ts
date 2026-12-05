import type { Card, Suit } from '@street/engine';
import type { GameStatePayload } from '../../../apps/server/src/types.js';

const suits: Suit[] = ['H', 'D', 'S', 'C'];
const normalRanks = new Set(['4', '5', '6', '7', '9', '10']);

export function canFinish(card: Card, kadiCalled: boolean): boolean {
  return kadiCalled && normalRanks.has(card.rank);
}

export function shouldCallKadiAfterPlay(handSize: number, playedCardCount: number, rank: Card['rank']): boolean {
  return handSize - playedCardCount === 1 && rank !== 'Q' && rank !== '8';
}

function choose<T>(values: readonly T[], random: () => number): T | null {
  if (values.length === 0) return null;
  return values[Math.floor(random() * values.length)] ?? null;
}

export function parameters(card: Card, state: GameStatePayload, random: () => number = Math.random): Record<string, unknown> | null {
  if (card.rank !== 'A') return {};
  if (card.suit === 'S') {
    const ownHand = state.players.find((player) => player.seat === state.current)?.hand ?? [];
    const requestable = ownHand.filter((held) => held.id !== card.id && normalRanks.has(held.rank) && held.suit !== null);
    const requested = choose(requestable, random);
    return requested ? { request: { suit: requested.suit!, rank: requested.rank } } : null;
  }
  if (state.pending?.kind === 'DRAW') return {};
  if (state.requirement.kind === 'REQUEST') return { cancelPart: state.requirement.suit !== null ? 'SUIT' : 'RANK' };
  return { chosenSuit: choose(suits, random) };
}
