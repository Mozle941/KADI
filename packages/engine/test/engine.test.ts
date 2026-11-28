import { describe, expect, it } from 'vitest';
import { applyAction, createGame, legalCardIds, viewFor, type GameState } from '../src/index.js';

const config = { players: 2, cardsPerPlayer: 3, drawCap: 10, turnSeconds: 15 } as const;
const rng = (): number => 0.37;
const makeState = (): GameState => createGame(config, ['a', 'b'], 0, rng, 1000);
const withTop = (state: GameState, cardId: string): GameState => {
  const cards = [...state.players.flatMap((player) => player.hand), ...state.drawPile, ...state.discard];
  const top = cards.find((card) => card.id === cardId);
  if (!top) throw new Error(`Missing card ${cardId}`);
  return { ...state, players: state.players.map((player) => ({ ...player, hand: [] })), discard: [top], drawPile: cards.filter((card) => card.id !== cardId) };
};
const withHands = (state: GameState, first: string[], second: string[] = []): GameState => {
  const cards = [...state.players.flatMap((player) => player.hand), ...state.drawPile, ...state.discard];
  const find = (id: string) => {
    const card = cards.find((candidate) => candidate.id === id);
    if (!card) throw new Error(`Missing card ${id}`);
    return card;
  };
  const top = state.discard.at(-1)!;
  const used = new Set([...first, ...second, top.id]);
  const remaining = cards.filter((card) => !used.has(card.id));
  return {
    ...state,
    players: state.players.map((player) => ({ ...player, hand: (player.seat === 0 ? first : second).map(find) })),
    discard: [top],
    drawPile: remaining,
  };
};

const play = (state: GameState, cardId: string, extra: Record<string, unknown> = {}): ReturnType<typeof applyAction> =>
  applyAction(state, { type: 'PLAY', seat: 0, items: [{ cardId, ...extra }] }, 1000, rng);

describe('setup and views', () => {
  it('creates 54 unique cards and chooses a 4–7 starter deterministically', () => {
    const state = makeState();
    const cards = [...state.players.flatMap((player) => player.hand), ...state.drawPile, ...state.discard];
    expect(cards).toHaveLength(54);
    expect(new Set(cards.map((card) => card.id)).size).toBe(54);
    expect(['4', '5', '6', '7']).toContain(state.discard.at(-1)?.rank);
    expect(state.deadline).toBe(16_000);
  });

  it('hides other hands and draw-pile order', () => {
    const state = makeState();
    const view = viewFor(state, 0);
    expect(view.players[0]?.hand).toHaveLength(3);
    expect(view.players[1]?.hand).toEqual([]);
    expect(view.players[1]?.handCount).toBe(3);
    expect(view).not.toHaveProperty('drawPile');
    expect(view.drawPileCount).toBe(state.drawPile.length);
    expect(view.discardCount).toBe(state.discard.length);
    expect(view.topCard).toEqual(state.discard.at(-1));
    expect(JSON.stringify(view)).not.toContain(state.drawPile[0]!.id);
  });

  it('rejects RNG output outside [0, 1)', () => {
    expect(() => createGame(config, ['a', 'b'], 0, () => 1, 1000)).toThrow(RangeError);
  });
});

describe('actions', () => {
  it('rejects a nonmatching card and preserves the exact input state', () => {
    const state = withHands(withTop(makeState(), '5H'), ['2S']);
    const snapshot = structuredClone(state);
    expect(play(state, '2S')).toEqual({ ok: false, error: 'ILLEGAL_PLAY' });
    expect(state).toEqual(snapshot);
  });

  it('adds draw penalties and advances the turn', () => {
    const state = withHands(withTop(makeState(), '5H'), ['2H', '9C']);
    const result = play(state, '2H');
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.state.pending).toEqual({ kind: 'DRAW', total: 2 });
      expect(result.state.current).toBe(1);
      expect(result.events).toContainEqual({ type: 'PENALTY_ADDED', total: 2 });
    }
  });

  it('eliminates a player with no legal penalty counter and advances play', () => {
    const base = createGame({ players: 3, cardsPerPlayer: 3, drawCap: 9, turnSeconds: 15 }, ['a', 'b', 'c'], 0, rng, 1000);
    const cards = [...base.players.flatMap((player) => player.hand), ...base.drawPile, ...base.discard];
    const top = cards.find((card) => card.id === '5H')!;
    const forfeiter = cards.find((card) => card.id === '9C')!;
    const state: GameState = {
      ...base,
      players: base.players.map((player) => ({ ...player, hand: player.seat === 0 ? [forfeiter] : [] })),
      drawPile: cards.filter((card) => card.id !== top.id && card.id !== forfeiter.id),
      discard: [top],
      pending: { kind: 'DRAW', total: 5 },
    };
    const result = applyAction(state, { type: 'FORFEIT_PENALTY', seat: 0 }, 1000, rng);

    expect(legalCardIds(state, 0)).toEqual([]);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.state.players[0]!.status).toBe('ELIMINATED');
      expect(result.state.players[0]!.hand).toEqual([]);
      expect(result.state.current).toBe(1);
      expect(result.state.phase).toBe('PLAYING');
      expect(result.state.pending).toBeNull();
      expect(result.state.discard.at(-1)).toEqual(top);
      expect(result.events).toContainEqual({ type: 'ELIMINATED', seat: 0, reason: 'NO_PENALTY_COUNTER' });
      expect([...result.state.players.flatMap((player) => player.hand), ...result.state.drawPile, ...result.state.discard]).toHaveLength(54);
    }
  });

  it('rejects penalty forfeiture while a legal counter-card is available', () => {
    const base = withHands(withTop(makeState(), '5H'), ['2H']);
    const state: GameState = { ...base, pending: { kind: 'DRAW', total: 2 } };
    expect(legalCardIds(state, 0)).toContain('2H');
    expect(applyAction(state, { type: 'FORFEIT_PENALTY', seat: 0 }, 1000, rng)).toEqual({ ok: false, error: 'ILLEGAL_PLAY' });
  });

  it('sets an answer obligation and allows a same-turn answer chain', () => {
    const state = withHands(withTop(makeState(), '6S'), ['8S', '5S', '9C']);
    const result = applyAction(state, { type: 'PLAY', seat: 0, items: [{ cardId: '8S' }, { cardId: '5S' }] }, 1000, rng);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.state.pending).toBeNull();
      expect(result.state.current).toBe(1);
      expect(result.state.discard.at(-1)?.id).toBe('5S');
    }
  });

  it.each(['JOKER-R', 'AH'])('rejects %s during a pending ANSWER without mutation', (cardId) => {
    const state = { ...withHands(withTop(makeState(), '6S'), [cardId]), pending: { kind: 'ANSWER' as const, suit: 'S' as const } };
    const snapshot = structuredClone(state);
    expect(play(state, cardId, cardId === 'AH' ? { chosenSuit: 'H' } : {})).toEqual({ ok: false, error: 'UNSPECIFIED_RULE' });
    expect(state).toEqual(snapshot);
  });

  it('allows Ace of Spades to override a REQUEST and request a held Normal card', () => {
    const base = withHands(withTop(makeState(), '5H'), ['AS', '9C']);
    const state: GameState = { ...base, requirement: { kind: 'REQUEST', suit: 'D', rank: '4' } };
    const result = play(state, 'AS', { request: { suit: 'C', rank: '9' } });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.state.requirement).toEqual({ kind: 'REQUEST', suit: 'C', rank: '9' });
  });

  it.each([
    { suit: 'C' as const, rank: 'K' as const },
    { suit: 'H' as const, rank: '4' as const },
  ])('rejects an Ace of Spades request for a power or unheld card', (request) => {
    const state = withHands(withTop(makeState(), '5H'), ['AS', '9C']);
    expect(play(state, 'AS', { request })).toEqual({ ok: false, error: 'ILLEGAL_PLAY' });
  });

  it('does not list Ace of Spades as playable if the player holds no Normal request card', () => {
    const state = withHands(withTop(makeState(), '5H'), ['AS', 'KH']);
    expect(legalCardIds(state, 0)).not.toContain('AS');
  });

  it('rejects irrelevant play parameters and invalid REQUEST cancellation without mutation', () => {
    const state = withHands(withTop(makeState(), '5H'), ['5S', 'AH']);
    expect(play(state, '5S', { chosenSuit: 'H' })).toEqual({ ok: false, error: 'ILLEGAL_PLAY' });
    const requestState = { ...state, requirement: { kind: 'REQUEST' as const, suit: 'H' as const, rank: null } };
    expect(play(requestState, 'AH', { cancelPart: 'RANK' })).toEqual({ ok: false, error: 'ILLEGAL_PLAY' });
  });

  it('lets a non-spades Ace cancel one specified REQUEST half', () => {
    const state = withHands(withTop(makeState(), '5H'), ['AH', '9C']);
    const requestState: GameState = { ...state, requirement: { kind: 'REQUEST', suit: 'H', rank: '9' } };
    const result = play(requestState, 'AH', { cancelPart: 'SUIT' });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.state.requirement).toEqual({ kind: 'REQUEST', suit: null, rank: '9' });
  });

  it('reshuffles discard cards and draws the full penalty while keeping the played top card', () => {
    const base = withTop(makeState(), '5H');
    const available = base.drawPile;
    const state: GameState = {
      ...base,
      drawPile: available.slice(0, 2),
      discard: [...available.slice(2), base.discard[0]!],
      pending: { kind: 'DRAW', total: 5 },
    };
    const result = applyAction(state, { type: 'DRAW', seat: 0 }, 1000, rng);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.state.players[0]!.hand).toHaveLength(5);
      expect(result.state.discard.at(-1)?.id).toBe('5H');
      expect(result.events).toContainEqual({ type: 'RESHUFFLED' });
    }
  });

  it('eliminates a player when recycling still cannot satisfy a full penalty draw', () => {
    const base = createGame({ players: 7, cardsPerPlayer: 3, drawCap: 10, turnSeconds: 15 }, Array.from({ length: 7 }, (_, seat) => `p${seat}`), 0, rng, 1000);
    const top = base.discard.at(-1)!;
    const remaining = [...base.players.flatMap((player) => player.hand), ...base.drawPile, ...base.discard].filter((card) => card.id !== top.id);
    const state: GameState = {
      ...base,
      players: base.players.map((player) => ({ ...player, hand: player.seat === 0 ? [remaining[4]!] : remaining.slice(5 + (player.seat - 1) * 8, 5 + player.seat * 8) })),
      drawPile: remaining.slice(0, 2),
      discard: [...remaining.slice(2, 4), top],
      pending: { kind: 'DRAW', total: 5 },
    };
    const result = applyAction(state, { type: 'DRAW', seat: 0 }, 1000, rng);

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.state.players[0]!.status).toBe('ELIMINATED');
      expect(result.state.players[0]!.hand).toEqual([]);
      expect(result.state.current).toBe(1);
      expect(result.state.phase).toBe('PLAYING');
      expect(result.state.pending).toBeNull();
      expect(result.state.discard.at(-1)).toEqual(top);
      expect(result.state.discard).toContainEqual(remaining[4]);
      expect(result.state.drawPile).toHaveLength(4);
      expect(result.events).toContainEqual({ type: 'RESHUFFLED' });
      expect(result.events).toContainEqual({ type: 'ELIMINATED', seat: 0, reason: 'INSUFFICIENT_PENALTY' });
      const cards = [...result.state.players.flatMap((player) => player.hand), ...result.state.drawPile, ...result.state.discard];
      expect(cards).toHaveLength(54);
      expect(new Set(cards.map((card) => card.id)).size).toBe(54);
    }
  });

  it('preserves the top discard when an over-limit player is eliminated', () => {
    const base = withTop(makeState(), '5H');
    const state: GameState = {
      ...base,
      drawCap: 1,
      players: base.players.map((player, seat) => ({ ...player, hand: seat === 0 ? [base.drawPile[0]!] : [] })),
      drawPile: base.drawPile.slice(1),
    };
    const result = applyAction(state, { type: 'DRAW', seat: 0 }, 1000, rng);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.state.players[0]!.status).toBe('ELIMINATED');
      expect(result.state.discard.at(-1)?.id).toBe('5H');
      expect(result.state.discard.at(-3)?.id).toBe(state.players[0]!.hand[0]?.id);
    }
  });

  it('finishes as a void game if a draw eliminates the last ACTIVE player', () => {
    const base = withTop(makeState(), '5H');
    const available = base.drawPile;
    const state: GameState = {
      ...base,
      drawCap: 1,
      players: [
        { ...base.players[0]!, hand: [available[0]!], status: 'ACTIVE' },
        { ...base.players[1]!, hand: [], status: 'ELIMINATED' },
      ],
      drawPile: available.slice(1),
    };
    const result = applyAction(state, { type: 'DRAW', seat: 0 }, 1000, rng);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.state.phase).toBe('FINISHED');
      expect(result.state.winnerSeat).toBeNull();
      expect(result.events).toContainEqual({ type: 'GAME_OVER', winnerSeat: null });
    }
  });

  it('rejects malformed external states/actions but allows a draw even when a legal card exists', () => {
    const state = withHands(withTop(makeState(), '5H'), ['2H', '9C']);
    const malformed = structuredClone(state);
    malformed.drawPile[0] = malformed.players[0]!.hand[0]!;
    expect(applyAction(malformed, { type: 'DRAW', seat: 0 }, 1000, rng)).toEqual({ ok: false, error: 'UNSPECIFIED_RULE' });
    expect(legalCardIds(state, 0)).toContain('2H');
    const draw = applyAction(state, { type: 'DRAW', seat: 0 }, 1000, rng);
    expect(draw.ok).toBe(true);
    if (draw.ok) {
      expect(draw.state.players[0]!.hand).toHaveLength(3);
      expect(draw.state.current).toBe(1);
    }
  });

  it('allows a player to draw instead of answering a question even when an answer card is available', () => {
    const base = withHands(withTop(makeState(), '6S'), ['5S', '9C']);
    const state: GameState = { ...base, pending: { kind: 'ANSWER', suit: 'S' } };
    expect(legalCardIds(state, 0)).toContain('5S');
    const result = applyAction(state, { type: 'DRAW', seat: 0 }, 1000, rng);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.state.pending).toBeNull();
      expect(result.state.players[0]!.hand).toHaveLength(3);
      expect(result.state.current).toBe(1);
    }
  });

  it('rejects early timeout and wrong-seat actions', () => {
    const state = makeState();
    expect(applyAction(state, { type: 'TIMEOUT', seat: 0 }, 1000, rng)).toEqual({ ok: false, error: 'TIMEOUT_NOT_DUE' });
    expect(applyAction(state, { type: 'DRAW', seat: 1 }, 1000, rng)).toEqual({ ok: false, error: 'NOT_YOUR_TURN' });
  });

  it('lets the current player leave, clears obligations and places the hand below the top discard', () => {
    const base = withHands(withTop(makeState(), '5H'), ['2S', '9C'], ['7D']);
    const state: GameState = { ...base, pending: { kind: 'DRAW', total: 4 }, requirement: { kind: 'SUIT', suit: 'D' }, players: base.players.map((p, seat) => ({ ...p, kadiCalled: seat === 0 })) };
    const result = applyAction(state, { type: 'LEAVE', seat: 0 }, 2500, rng);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.state.players[0]!.status).toBe('REMOVED');
      expect(result.state.players[0]!.kadiCalled).toBe(false);
      expect(result.state.discard.slice(-3).map((card) => card.id)).toEqual(['2S', '9C', '5H']);
      expect(result.state.current).toBe(1);
      expect(result.state.pending).toBeNull();
      expect(result.state.requirement).toEqual({ kind: 'SUIT', suit: 'D' });
      expect(result.state.deadline).toBe(17_500);
      expect(result.events).toContainEqual({ type: 'REMOVED', seat: 0, reason: 'LEFT' });
      expect([...result.state.players.flatMap((p) => p.hand), ...result.state.drawPile, ...result.state.discard]).toHaveLength(54);
    }
  });

  it('lets a non-current player leave without changing turn state and supports ANSWER pending', () => {
    const base = withHands(withTop(makeState(), '5H'), ['9C'], ['2S', '7D']);
    const state: GameState = { ...base, pending: { kind: 'ANSWER', suit: 'S' }, deadline: 9000 };
    const result = applyAction(state, { type: 'LEAVE', seat: 1 }, 2500, rng);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.state.current).toBe(0);
      expect(result.state.pending).toEqual({ kind: 'ANSWER', suit: 'S' });
      expect(result.state.deadline).toBe(9000);
      expect(result.state.discard.slice(-3).map((card) => card.id)).toEqual(['2S', '7D', '5H']);
    }
  });

  it('rejects leaving in a non-playing phase or from a non-active status', () => {
    const state = makeState();
    expect(applyAction({ ...state, phase: 'FINISHED', winnerSeat: 0 }, { type: 'LEAVE', seat: 1 }, 2000, rng)).toEqual({ ok: false, error: 'ILLEGAL_PLAY' });
    expect(applyAction({ ...state, players: state.players.map((p, seat) => seat === 1 ? { ...p, status: 'REMOVED' } : p) }, { type: 'LEAVE', seat: 1 }, 2000, rng)).toEqual({ ok: false, error: 'ILLEGAL_PLAY' });
  });

  it('keeps state unchanged when leaving would result in zero ACTIVE players, and finishes with one winner otherwise', () => {
    const base = makeState();
    const zeroActive = { ...base, players: base.players.map((p, seat) => seat === 0 ? p : { ...p, status: 'REMOVED' as const }) };
    const snapshot = structuredClone(zeroActive);
    expect(applyAction(zeroActive, { type: 'LEAVE', seat: 0 }, 2000, rng)).toEqual({ ok: false, error: 'UNSPECIFIED_RULE' });
    expect(zeroActive).toEqual(snapshot);
    const result = applyAction(base, { type: 'LEAVE', seat: 0 }, 2000, rng);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.state.phase).toBe('FINISHED');
      expect(result.state.winnerSeat).toBe(1);
      expect(result.events).toContainEqual({ type: 'GAME_OVER', winnerSeat: 1 });
    }
  });

  it('labels third-timeout removal with TIMEOUTS', () => {
    const base = withHands(withTop(makeState(), '5H'), ['9C'], ['7D']);
    const state = { ...base, players: base.players.map((p, seat) => seat === 0 ? { ...p, timeouts: 2 } : p), deadline: 1000 };
    const result = applyAction(state, { type: 'TIMEOUT', seat: 0 }, 1000, rng);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.events).toContainEqual({ type: 'REMOVED', seat: 0, reason: 'TIMEOUTS' });
  });

  it('preserves card conservation and valid states during seeded random play including LEAVE', () => {
    let seed = 123456789;
    const random = (): number => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 0x1_0000_0000; };
    let state = createGame({ players: 4, cardsPerPlayer: 3, drawCap: 10, turnSeconds: 15 }, ['a', 'b', 'c', 'd'], 0, random, 0);
    for (let step = 0; step < 150 && state.phase === 'PLAYING'; step += 1) {
      const active = state.players.filter((player) => player.status === 'ACTIVE');
      if (active.length > 1 && random() < 0.04) {
        const leaving = active[Math.floor(random() * active.length)]!;
        const left = applyAction(state, { type: 'LEAVE', seat: leaving.seat }, state.deadline, random);
        expect(left.ok).toBe(true);
        if (left.ok) state = left.state;
      } else {
        const current = state.players[state.current]!;
        const legal = legalCardIds(state, state.current);
        const action = legal.length > 0
          ? { type: 'PLAY' as const, seat: state.current, items: [{ cardId: legal[0]!, ...(current.hand.find((card) => card.id === legal[0])?.rank === 'A' ? { chosenSuit: 'H' as const } : {}) }] }
          : { type: 'DRAW' as const, seat: state.current };
        const applied = applyAction(state, action, state.deadline, random);
        if (applied.ok) state = applied.state;
        else {
          const timeout = applyAction(state, { type: 'TIMEOUT', seat: state.current }, state.deadline, random);
          if (timeout.ok) state = timeout.state;
          else break;
        }
      }
      const cards = [...state.players.flatMap((player) => player.hand), ...state.drawPile, ...state.discard];
      expect(cards).toHaveLength(54);
      expect(new Set(cards.map((card) => card.id)).size).toBe(54);
    }
  });
});
