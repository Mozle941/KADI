import type { Card, GameView, Pending, PlayItem, Rank, Requirement, Suit } from '@street/engine';

export type Level = 'BEGINNER' | 'INTERMEDIATE' | 'EXPERT';
export type BotContext = { seat: number; playerCount: number; cardsPerPlayer: number; drawCap: number };
export type Observation =
  | { kind: 'PLAYED'; seat: number; cards: Card[] }
  | { kind: 'DREW'; seat: number; count: number }
  | { kind: 'KADI'; seat: number }
  | { kind: 'STATUS'; seat: number; status: 'ACTIVE' | 'ELIMINATED' | 'REMOVED' }
  | { kind: 'RESHUFFLE' };
export type BotDecision = { type: 'PLAY'; items: PlayItem[] } | { type: 'DRAW' } | { type: 'FORFEIT_PENALTY' } | { type: 'STUCK'; reason: 'NO_ENGINE_VALID_ACTION' };

export interface Bot {
  observe(observation: Observation): void;
  decide(view: GameView, legalCardIds: string[]): BotDecision;
  wantsKadi(view: GameView): boolean;
}

const SUITS: Suit[] = ['H', 'D', 'S', 'C'];
const RANKS: Rank[] = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
const isNormal = (card: Card): boolean => ['4', '5', '6', '7', '9', '10'].includes(card.rank);
const isAnswerCard = (card: Card, pending: Pending, top: Card): boolean => pending?.kind === 'ANSWER' &&
  ((['4', '5', '6', '7'].includes(card.rank) && card.suit === pending.suit) ||
    ((card.rank === 'Q' || card.rank === '8') && (card.rank === top.rank || card.suit === top.suit)));
const randomIndex = (length: number, rng: () => number): number => {
  if (length <= 0) return 0;
  const value = rng();
  if (!Number.isFinite(value) || value < 0 || value >= 1) throw new RangeError('rng must return a value in [0, 1)');
  return Math.floor(value * length);
};

function suitCounts(cards: Card[]): Map<Suit, number> {
  const counts = new Map<Suit, number>(SUITS.map((suit) => [suit, 0]));
  for (const card of cards) if (card.suit !== null) counts.set(card.suit, (counts.get(card.suit) ?? 0) + 1);
  return counts;
}

function makeItem(card: Card, hand: Card[], requirement: Requirement, pending: Pending, rng: () => number): PlayItem {
  if (card.rank !== 'A') return { cardId: card.id };
  if (card.suit === 'S') {
    const requestable = hand.filter((candidate) => candidate.id !== card.id && isNormal(candidate) && candidate.suit !== null);
    const requested = requestable[randomIndex(requestable.length, rng)];
    return { cardId: card.id, request: { suit: requested?.suit ?? 'H', rank: requested?.rank ?? '4' } };
  }
  if (pending?.kind === 'DRAW') return { cardId: card.id };
  if (requirement.kind === 'REQUEST') {
    if (requirement.suit !== null) return { cardId: card.id, cancelPart: 'SUIT' };
    if (requirement.rank !== null) return { cardId: card.id, cancelPart: 'RANK' };
    return { cardId: card.id, chosenSuit: card.suit ?? 'H' };
  }
  const counts = suitCounts(hand.filter((candidate) => candidate.id !== card.id));
  const max = Math.max(...SUITS.map((suit) => counts.get(suit) ?? 0));
  const options = SUITS.filter((suit) => counts.get(suit) === max);
  return { cardId: card.id, chosenSuit: options[randomIndex(options.length, rng)] ?? card.suit ?? 'H' };
}

function chainFor(first: Card, hand: Card[], ids: Set<string>, requirement: Requirement, pending: Pending): PlayItem[] {
  const available = hand.filter((card) => card.id !== first.id && ids.has(card.id));
  if (pending !== null) return [{ cardId: first.id }];
  const compatible = available.filter((card) => card.rank === first.rank || (first.suit !== null && card.suit === first.suit));
  const ordered = compatible.sort((a, b) => Number(isNormal(b)) - Number(isNormal(a)) || a.id.localeCompare(b.id));
  const chain = [first, ...ordered];
  const items: PlayItem[] = [];
  for (let index = 0; index < chain.length; index += 1) {
    const card = chain[index]!;
    const prior = index === 0 ? requirement : { kind: 'MATCH_TOP' as const };
    if (card.rank === 'A' || ['2', '3', 'J', 'K', 'Q', '8', 'JOKER'].includes(card.rank)) break;
    if (index === 0 && !ids.has(card.id)) break;
    items.push({ cardId: card.id });
  }
  return items.length > 0 ? items : [{ cardId: first.id }];
}

function cardScore(level: Level, card: Card, hand: Card[], view: GameView, ctx: BotContext): number {
  if (level === 'BEGINNER') return 0;
  let score = 0;
  if (level === 'EXPERT') {
    const active = view.players.filter((player) => player.status === 'ACTIVE');
    const nearest = [...active].sort((a, b) => a.handCount - b.handCount)[0];
    if (nearest && nearest.handCount <= 2) score += ['2', '3', 'JOKER', 'Q', '8'].includes(card.rank) ? 14 : 0;
    score += Math.max(0, ctx.drawCap - hand.length - 1) * (['2', '3', 'JOKER'].includes(card.rank) ? 3 : 0);
  }
  if (view.pending?.kind === 'DRAW') {
    if (card.rank === '2') score += 8;
    if (card.rank === '3') score += 10;
    if (card.rank === 'JOKER') score += 9;
    if (card.rank === 'J' || card.rank === 'K') score += 5;
    if (card.rank === 'A') score += 6;
  }
  if (view.pending?.kind === 'ANSWER' && isAnswerCard(card, view.pending, view.topCard)) score += 20;
  if (card.rank === 'A' || card.rank === 'K' || card.rank === 'J') {
    const powers = hand.filter((other) => ['A', 'K', 'J'].includes(other.rank)).length;
    score += hand.length > 2 && powers <= 1 ? -8 : 2;
  }
  if (card.rank === '2' || card.rank === '3' || card.rank === 'JOKER') {
    const total = view.pending?.kind === 'DRAW' ? view.pending.total : 0;
    if (total + (card.rank === '2' ? 2 : card.rank === '3' ? 3 : 5) >= ctx.drawCap - hand.length) score -= 6;
  }
  return score;
}

export function createBot(level: Level, ctx: BotContext, rng: () => number): Bot {
  if (!['BEGINNER', 'INTERMEDIATE', 'EXPERT'].includes(level)) throw new RangeError('Invalid bot level');
  if (!Number.isInteger(ctx.seat) || ctx.seat < 0 || ctx.seat >= ctx.playerCount || !Number.isInteger(ctx.playerCount) || ctx.playerCount < 2 || ctx.playerCount > 7 || !Number.isInteger(ctx.cardsPerPlayer) || !Number.isInteger(ctx.drawCap)) throw new RangeError('Invalid bot context');
  const publicPlayed = new Set<string>();
  const publicCounts = new Map<number, number>();
  let kadiCalled = false;
  return {
    observe(observation) {
      if (observation.kind === 'RESHUFFLE') publicPlayed.clear();
      else if (observation.kind === 'PLAYED') for (const card of observation.cards) publicPlayed.add(card.id);
      else if (observation.kind === 'DREW') publicCounts.set(observation.seat, (publicCounts.get(observation.seat) ?? 0) + observation.count);
      else if (observation.kind === 'KADI' && observation.seat === ctx.seat) kadiCalled = true;
    },
    decide(view, legalCardIds) {
      const own = view.players[ctx.seat];
      if (!own || view.current !== ctx.seat || own.status !== 'ACTIVE') return { type: 'DRAW' };
      const hand = own.hand;
      const ids = new Set(legalCardIds);
      const legal = hand.filter((card) => ids.has(card.id));
      if (view.pending?.kind === 'DRAW' && legal.length === 0) return { type: 'FORFEIT_PENALTY' };
      if (view.pending?.kind === 'ANSWER' && legal.length === 0) return { type: 'DRAW' };
      if (own.handCount === 1 && hand.length === 1 && (!isNormal(hand[0]!) || !kadiCalled)) {
        return { type: 'DRAW' };
      }
      if (legal.length === 0) return { type: 'DRAW' };
      if (own.handCount === 1 && hand.length === 1 && isNormal(hand[0]!) && kadiCalled) {
        return { type: 'PLAY', items: [makeItem(legal[0]!, hand, view.requirement, view.pending, rng)] };
      }
      const drawCount = view.pending?.kind === 'DRAW' ? view.pending.total : 1;
      const wouldExceedCap = own.handCount + drawCount > ctx.drawCap;
      if (wouldExceedCap) {
        // Drawing would eliminate this bot; take a legal answer/play instead.
      } else if (view.pending?.kind === 'ANSWER') {
        // Preserve answer cards when the hand has room; answer immediately when near the cap.
        const shouldDraw = level === 'BEGINNER' ? randomIndex(4, rng) === 0 :
          level === 'INTERMEDIATE' ? randomIndex(5, rng) === 0 : randomIndex(8, rng) === 0;
        if (shouldDraw) return { type: 'DRAW' };
      } else if (view.pending?.kind === 'DRAW') {
        // Always play a valid counter when one is available.
      } else {
        // A normal draw is a deliberate option even with playable cards. Prefer it
        // occasionally when the hand is comfortable, preserving a matched card for later.
        const spareCards = ctx.drawCap - own.handCount;
        const shouldDraw = spareCards >= 3 && (level === 'BEGINNER' ? randomIndex(5, rng) === 0 :
          level === 'INTERMEDIATE' ? randomIndex(8, rng) === 0 : randomIndex(12, rng) === 0);
        if (shouldDraw) return { type: 'DRAW' };
      }
      const safeOptions = legal.filter((card) => hand.length !== 2 || isNormal(hand.find((other) => other.id !== card.id)!));
      const options = safeOptions.length > 0 ? [...safeOptions] : [...legal];
      if (level === 'BEGINNER') {
        const selected = options[randomIndex(options.length, rng)]!;
        return { type: 'PLAY', items: [makeItem(selected, hand, view.requirement, view.pending, rng)] };
      }
      options.sort((a, b) => cardScore(level, b, hand, view, ctx) - cardScore(level, a, hand, view, ctx) || a.id.localeCompare(b.id));
      const chosen = options[0]!;
      let items = [makeItem(chosen, hand, view.requirement, view.pending, rng)];
      if (isNormal(chosen)) {
        const chain = chainFor(chosen, hand, ids, view.requirement, view.pending);
        while (chain.length > 1 && hand.length - chain.length === 1) {
          const remaining = hand.find((card) => !chain.some((item) => item.cardId === card.id));
          if (remaining && isNormal(remaining)) break;
          chain.pop();
        }
        if (chain.length > items.length) items = chain;
      }
      return { type: 'PLAY', items };
    },
    wantsKadi(view) {
      if (level === 'BEGINNER') return randomIndex(2, rng) === 1;
      const player = view.players[ctx.seat];
      if (!player || player.handCount !== 1) return false;
      const last = player.hand[0];
      if (!last || !isNormal(last)) return false;
      if (level === 'EXPERT') return true;
      return view.players.some((candidate) => candidate.seat !== ctx.seat && candidate.status === 'ACTIVE' && candidate.handCount > 0);
    },
  };
}
