import type { Card, GameView, Suit } from '@street/engine';

export type ParamPlan =
  | { kind: 'none' }
  | { kind: 'chooseSuit' }
  | { kind: 'chooseCancelPart'; parts: Array<'SUIT' | 'RANK'> }
  | { kind: 'chooseRequest'; suits: Suit[] };

const NORMAL_RANKS: Card['rank'][] = ['4', '5', '6', '7', '9', '10'];

export function paramPlan(card: Card, view: Pick<GameView, 'requirement' | 'pending' | 'players' | 'current'>): ParamPlan {
  if (card.rank !== 'A') return { kind: 'none' };
  if (card.suit === 'S') {
    const hand = view.players.find((player) => player.seat === view.current)?.hand ?? [];
    const suits = (['H', 'D', 'S', 'C'] as const).filter((suit) => hand.some((held) => held.id !== card.id && held.suit === suit && NORMAL_RANKS.includes(held.rank)));
    return { kind: 'chooseRequest', suits };
  }
  if (view.pending?.kind === 'DRAW') return { kind: 'none' };
  if (view.requirement.kind === 'REQUEST') {
    const parts: Array<'SUIT' | 'RANK'> = [];
    if (view.requirement.suit !== null) parts.push('SUIT');
    if (view.requirement.rank !== null) parts.push('RANK');
    return parts.length > 0 ? { kind: 'chooseCancelPart', parts } : { kind: 'chooseSuit' };
  }
  return { kind: 'chooseSuit' };
}
