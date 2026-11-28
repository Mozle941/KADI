import { describe, expect, it } from 'vitest';
import { applyAction, createGame, legalCardIds, viewFor } from '@street/engine';
import type { Card, GameState } from '@street/engine';
import { createBot, type Level } from '../src/index.js';

const seeded = (seed: number): (() => number) => {
  let value = seed >>> 0;
  return () => {
    value = (value + 0x6d2b79f5) | 0;
    let t = value;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

const runBotDecision = (state: GameState, seat: number, bot: ReturnType<typeof createBot>, rng: () => number): GameState | null => {
  const view = viewFor(state, seat);
  const legal = legalCardIds(state, seat);
  const decision = bot.decide(view, legal);
  if (decision.type === 'STUCK') {
    expect(decision).toEqual({ type: 'STUCK', reason: 'NO_ENGINE_VALID_ACTION' });
    expect(state.players[seat]?.hand).toHaveLength(1);
    return null;
  }
  if (decision.type === 'DRAW') {
    const result = applyAction(state, { type: 'DRAW', seat }, 0, rng);
    if (!result.ok) {
      const needed = state.pending?.kind === 'DRAW' ? state.pending.total : 1;
      const available = state.drawPile.length + Math.max(0, state.discard.length - 1);
      expect(state.pending?.kind).not.toBe('DRAW');
      expect(result.error).toBe('UNSPECIFIED_RULE');
      expect(available).toBeLessThan(needed);
      return null;
    }
    return result.ok ? result.state : state;
  }
  if (decision.type === 'FORFEIT_PENALTY') {
    const result = applyAction(state, { type: 'FORFEIT_PENALTY', seat }, 0, rng);
    expect(result.ok).toBe(true);
    return result.ok ? result.state : state;
  }
  expect(legal).toContain(decision.items[0]?.cardId);
  let accepted: GameState | null = null;
  for (let length = decision.items.length; length > 0; length -= 1) {
    const result = applyAction(state, { type: 'PLAY', seat, items: decision.items.slice(0, length) }, 0, rng);
    if (result.ok) {
      accepted = result.state;
      break;
    }
    if (length === 1) expect(['ILLEGAL_PLAY', 'UNSPECIFIED_RULE']).not.toContain(result.error);
  }
  expect(accepted, JSON.stringify({ seat, pending: state.pending, requirement: state.requirement, hand: state.players[seat]?.hand, legal, decision })).not.toBeNull();
  return accepted ?? state;
};

describe('bots', () => {
  it('uses deterministic decisions for identical views and RNG streams', () => {
    const rng1 = seeded(100);
    const state = createGame({ players: 2, cardsPerPlayer: 4, drawCap: 9, turnSeconds: 15 }, ['Human', 'Bot 1'], 1, rng1, 0);
    const view = viewFor(state, 1);
    const legal = legalCardIds(state, 1);
    const first = createBot('INTERMEDIATE', { seat: 1, playerCount: 2, cardsPerPlayer: 4, drawCap: 9 }, seeded(50)).decide(view, legal);
    const second = createBot('INTERMEDIATE', { seat: 1, playerCount: 2, cardsPerPlayer: 4, drawCap: 9 }, seeded(50)).decide(view, legal);
    expect(first).toEqual(second);
  });

  it('never proposes an engine-rejected first action or illegal draw', () => {
    const levels: Level[] = ['BEGINNER', 'INTERMEDIATE', 'EXPERT'];
    for (let players = 2; players <= 7; players += 1) {
      for (const level of levels) {
        for (let seed = 1; seed <= 80; seed += 1) {
          const rng = seeded(seed + players * 10_000);
          const ids = Array.from({ length: players }, (_, index) => index === 0 ? 'Human' : `Bot ${index}`);
          let state = createGame({ players, cardsPerPlayer: 4, drawCap: 9, turnSeconds: 15 }, ids, seed % players, rng, 0);
          const bots = ids.map((_, seat) => createBot(level, { seat, playerCount: players, cardsPerPlayer: 4, drawCap: 9 }, seeded(seed * 100 + seat + 1)));
          let steps = 0;
          while (state.phase === 'PLAYING' && steps < 300) {
            if (state.kadiWindow) {
              const callerSeat = state.kadiWindow.callerSeat;
              const caller = bots[callerSeat];
              if (caller?.wantsKadi(viewFor(state, callerSeat))) {
                const called = applyAction(state, { type: 'CALL_KADI', seat: callerSeat }, 0, rng);
                if (called.ok) {
                  state = called.state;
                  caller?.observe({ kind: 'KADI', seat: callerSeat });
                }
              }
            }
            const seat = state.current;
            const bot = bots[seat];
            if (!bot) throw new Error(`Missing bot for seat ${seat}`);
            const nextState = runBotDecision(state, seat, bot, seeded(seed * 10 + seat + steps));
            if (nextState === null) break;
            expect(nextState).not.toBe(state);
            state = nextState;
            steps += 1;
          }
        }
      }
    }
  });

  it('continues a 7-player game by eliminating bots with no legal penalty counter', () => {
    const seed = 809;
    const players = 7;
    const engineRng = seeded(seed * 997);
    let state = createGame({ players, cardsPerPlayer: 4, drawCap: 9, turnSeconds: 15 }, Array.from({ length: players }, (_, seat) => `p${seat}`), seed % players, engineRng, 0);
    const bots = Array.from({ length: players }, (_, seat) => createBot('EXPERT', { seat, playerCount: players, cardsPerPlayer: 4, drawCap: 9 }, seeded(seed * 31 + seat)));
    let sawForfeit = false;

    for (let steps = 0; state.phase === 'PLAYING' && steps < 130; steps += 1) {
      if (state.kadiWindow) {
        const callerSeat = state.kadiWindow.callerSeat;
        const caller = bots[callerSeat];
        if (caller?.wantsKadi(viewFor(state, callerSeat))) {
          const called = applyAction(state, { type: 'CALL_KADI', seat: callerSeat }, 0, engineRng);
          if (called.ok) {
            state = called.state;
            caller.observe({ kind: 'KADI', seat: callerSeat });
          }
        }
      }

      const seat = state.current;
      const decision = bots[seat]!.decide(viewFor(state, seat), legalCardIds(state, seat));
      expect(decision.type).not.toBe('STUCK');
      if (decision.type === 'STUCK') break;
      let result = decision.type === 'DRAW'
        ? applyAction(state, { type: 'DRAW', seat }, 0, engineRng)
        : decision.type === 'FORFEIT_PENALTY'
          ? applyAction(state, { type: 'FORFEIT_PENALTY', seat }, 0, engineRng)
          : applyAction(state, { type: 'PLAY', seat, items: decision.items }, 0, engineRng);
      if (!result.ok && decision.type === 'PLAY') {
        for (let length = decision.items.length - 1; length >= 1 && !result.ok; length -= 1) {
          result = applyAction(state, { type: 'PLAY', seat, items: decision.items.slice(0, length) }, 0, engineRng);
        }
      }
      expect(result.ok, `turn ${steps}, seat ${seat}, pending ${JSON.stringify(state.pending)}`).toBe(true);
      if (!result.ok) break;
      if (decision.type === 'FORFEIT_PENALTY') {
        expect(result.events).toContainEqual({ type: 'ELIMINATED', seat, reason: 'NO_PENALTY_COUNTER' });
        expect(result.state.players[seat]!.status).toBe('ELIMINATED');
        expect(result.state.current).not.toBe(seat);
        sawForfeit = true;
      }
      state = result.state;
    }

    expect(sawForfeit).toBe(true);
  });

  it('chooses an engine-legal Ace of Spades request when it is available', () => {
    const original = createGame({ players: 2, cardsPerPlayer: 4, drawCap: 9, turnSeconds: 15 }, ['Human', 'Bot 1'], 1, seeded(4), 0);
    const allCards = [...original.players.flatMap((player) => player.hand), ...original.drawPile, ...original.discard];
    const ace = allCards.find((card) => card.id === 'AS')!;
    const four = allCards.find((card) => card.id === '4D')!;
    const nine = allCards.find((card) => card.id === '9C')!;
    const top = allCards.find((card) => card.id === '5H')!;
    const held = [ace, four, nine];
    const heldIds = new Set([...held.map((card) => card.id), top.id]);
    const state: GameState = {
      ...original,
      players: original.players.map((player) => player.seat === 1 ? { ...player, hand: held } : { ...player, hand: [] }),
      drawPile: allCards.filter((card) => !heldIds.has(card.id)),
      discard: [top], current: 1, requirement: { kind: 'MATCH_TOP' }, pending: null, kadiWindow: null,
    };
    const bot = createBot('EXPERT', { seat: 1, playerCount: 2, cardsPerPlayer: 3, drawCap: 5 }, seeded(11));
    const legal = legalCardIds(state, 1);
    expect(legal).toContain('AS');
    const result = bot.decide(viewFor(state, 1), legal);
    expect(result.type).toBe('PLAY');
    if (result.type === 'PLAY' && result.items[0]?.cardId === 'AS') {
      const request = result.items[0].request;
      expect(request).toBeDefined();
      expect(held.some((card) => card.rank === request?.rank && card.suit === request.suit && ['4', '5', '6', '7', '9', '10'].includes(card.rank))).toBe(true);
    } else {
      throw new Error('Bot did not choose its only legal card, Ace of Spades');
    }
  });

  it('plays a valid penalty counter or forfeits when it has no counter', () => {
    const base = viewFor(createGame({ players: 2, cardsPerPlayer: 3, drawCap: 8, turnSeconds: 15 }, ['Human', 'Bot'], 1, seeded(71), 0), 1);
    const makeView = (cards: Card[]) => ({
      ...base,
      current: 1,
      topCard: { id: '6S', rank: '6' as const, suit: 'S' as const, color: 'B' as const },
      pending: { kind: 'DRAW' as const, total: 5 },
      players: base.players.map((player) => player.seat === 1 ? { ...player, hand: cards, handCount: cards.length } : player),
    });
    const bot = createBot('EXPERT', { seat: 1, playerCount: 2, cardsPerPlayer: 3, drawCap: 8 }, () => 0);
    const counter = makeView([
      { id: '2H', rank: '2', suit: 'H', color: 'R' },
      { id: '9C', rank: '9', suit: 'C', color: 'B' },
    ]);
    const noCounter = makeView([
      { id: '9C', rank: '9', suit: 'C', color: 'B' },
      { id: '10C', rank: '10', suit: 'C', color: 'B' },
    ]);

    expect(bot.decide(counter, ['2H'])).toEqual({ type: 'PLAY', items: [{ cardId: '2H' }] });
    expect(bot.decide(noCounter, [])).toEqual({ type: 'FORFEIT_PENALTY' });
  });

  it('chooses between drawing and answering a pending question according to its risk strategy', () => {
    const base = viewFor(createGame({ players: 2, cardsPerPlayer: 3, drawCap: 8, turnSeconds: 15 }, ['Human', 'Bot'], 1, seeded(21), 0), 1);
    const view = {
      ...base,
      current: 1,
      topCard: { id: '6S', rank: '6' as const, suit: 'S' as const, color: 'B' as const },
      pending: { kind: 'ANSWER' as const, suit: 'S' as const },
      players: base.players.map((player) => player.seat === 1 ? {
        ...player,
        hand: [
          { id: '5S', rank: '5' as const, suit: 'S' as const, color: 'B' as const },
          { id: '9C', rank: '9' as const, suit: 'C' as const, color: 'B' as const },
        ],
        handCount: 2,
      } : player),
    };
    const cautious = createBot('EXPERT', { seat: 1, playerCount: 2, cardsPerPlayer: 3, drawCap: 8 }, () => 0);
    const answerFirst = createBot('EXPERT', { seat: 1, playerCount: 2, cardsPerPlayer: 3, drawCap: 8 }, () => 0.5);
    expect(cautious.decide(view, ['5S'])).toEqual({ type: 'DRAW' });
    expect(answerFirst.decide(view, ['5S'])).toEqual({ type: 'PLAY', items: [{ cardId: '5S' }] });
  });
});
