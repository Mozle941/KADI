export type Suit = 'H' | 'D' | 'S' | 'C';
export type Rank = 'A' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | '10' | 'J' | 'Q' | 'K' | 'JOKER';
export type Card = { id: string; rank: Rank; suit: Suit | null; color: 'R' | 'B' };
export type Requirement =
  | { kind: 'MATCH_TOP' }
  | { kind: 'SUIT'; suit: Suit }
  | { kind: 'COLOR'; color: 'R' | 'B' }
  | { kind: 'REQUEST'; suit: Suit | null; rank: Rank | null };
export type Pending = null | { kind: 'DRAW'; total: number } | { kind: 'ANSWER'; suit: Suit };
export type PlayItem = { cardId: string; chosenSuit?: Suit; request?: { suit: Suit; rank: Rank }; cancelPart?: 'SUIT' | 'RANK' };
export type Action =
  | { type: 'PLAY'; seat: number; items: PlayItem[] }
  | { type: 'DRAW'; seat: number }
  | { type: 'FORFEIT_PENALTY'; seat: number }
  | { type: 'CALL_KADI'; seat: number }
  | { type: 'TIMEOUT'; seat: number }
  | { type: 'LEAVE'; seat: number };
export type Player = { id: string; seat: number; hand: Card[]; status: 'ACTIVE' | 'ELIMINATED' | 'REMOVED'; timeouts: number; kadiCalled: boolean };
export type Event =
  | { type: 'KADI_CALLED'; seat: number }
  | { type: 'PENALTY_ADDED'; total: number }
  | { type: 'PENALTY_CANCELLED'; seat: number }
  | { type: 'DIRECTION_REVERSED' }
  | { type: 'SKIPPED'; seat: number }
  | { type: 'RESHUFFLED' }
  | { type: 'ELIMINATED'; seat: number; reason?: 'INSUFFICIENT_PENALTY' | 'NO_PENALTY_COUNTER' }
  | { type: 'REMOVED'; seat: number; reason?: 'TIMEOUTS' | 'LEFT' }
  | { type: 'GAME_OVER'; winnerSeat: number | null };
export type GameState = {
  players: Player[];
  drawPile: Card[];
  discard: Card[];
  direction: 1 | -1;
  current: number;
  deadline: number;
  drawCap: number;
  requirement: Requirement;
  pending: Pending;
  phase: 'PLAYING' | 'FINISHED';
  winnerSeat: number | null;
  skips: number;
  kadiWindow: { callerSeat: number; nextSeat: number } | null;
};
export type GameConfig = { players: number; cardsPerPlayer: number; drawCap: number; turnSeconds: 15 };
export type EngineError = 'NOT_YOUR_TURN' | 'CARD_NOT_IN_HAND' | 'ILLEGAL_PLAY' | 'MISSING_PARAM' | 'FINISH_NOT_ALLOWED' | 'KADI_WINDOW_CLOSED' | 'TIMEOUT_NOT_DUE' | 'GAME_FINISHED' | 'UNSPECIFIED_RULE';
export type ActionResult = { ok: true; state: GameState; events: Event[] } | { ok: false; error: EngineError };
export type PlayerView = {
  seat: number;
  hand: Card[];
  handCount: number;
  status: Player['status'];
  timeouts: number;
};
export type GameView = {
  players: PlayerView[];
  drawPileCount: number;
  discardCount: number;
  topCard: Card;
  requirement: Requirement;
  pending: Pending;
  direction: 1 | -1;
  current: number;
  deadline: number;
  phase: GameState['phase'];
  winnerSeat: number | null;
};

const SUITS: Suit[] = ['H', 'D', 'S', 'C'];
const RANKS: Rank[] = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
const isRed = (suit: Suit): boolean => suit === 'H' || suit === 'D';
const isAce = (card: Card): boolean => card.rank === 'A';
const isAceOfSpades = (card: Card): boolean => card.rank === 'A' && card.suit === 'S';
const isJoker = (card: Card): boolean => card.rank === 'JOKER';
const isNormal = (card: Card): boolean => ['4', '5', '6', '7', '9', '10'].includes(card.rank);
const isNormalRank = (rank: Rank): boolean => ['4', '5', '6', '7', '9', '10'].includes(rank);
const isAnswerRank = (rank: Rank): boolean => ['4', '5', '6', '7'].includes(rank);
const sameTop = (a: Card, b: Card): boolean => a.rank === b.rank || (a.suit !== null && a.suit === b.suit);
const makeDeck = (): Card[] => [
  ...SUITS.flatMap((suit) => RANKS.map((rank) => ({ id: `${rank}${suit}`, rank, suit, color: isRed(suit) ? 'R' as const : 'B' as const }))),
  { id: 'JOKER-R', rank: 'JOKER', suit: null, color: 'R' },
  { id: 'JOKER-B', rank: 'JOKER', suit: null, color: 'B' },
];
function randomValue(rng: () => number): number {
  const value = rng();
  if (!Number.isFinite(value) || value < 0 || value >= 1) throw new RangeError('RNG must return a value in [0, 1)');
  return value;
}
const shuffled = (cards: Card[], rng: () => number): Card[] => {
  const result = [...cards];
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = Math.floor(randomValue(rng) * (i + 1));
    [result[i], result[j]] = [result[j]!, result[i]!];
  }
  return result;
};

export function createGame(config: GameConfig, playerIds: string[], starterSeat: number, rng: () => number, now: number): GameState {
  if (!Number.isInteger(config.players) || config.players < 2 || config.players > 7 || playerIds.length !== config.players ||
      new Set(playerIds).size !== playerIds.length || !Number.isInteger(config.cardsPerPlayer) || config.cardsPerPlayer < 3 || config.cardsPerPlayer > 5 ||
      !Number.isInteger(config.drawCap) || config.drawCap < 1 || config.drawCap > 10 || config.turnSeconds !== 15 ||
      !Number.isInteger(starterSeat) || starterSeat < 0 || starterSeat >= config.players || !Number.isFinite(now)) {
    throw new RangeError('Invalid game configuration');
  }
  let pile = shuffled(makeDeck(), rng);
  const players: Player[] = playerIds.map((id, seat) => ({ id, seat, hand: [], status: 'ACTIVE', timeouts: 0, kadiCalled: false }));
  for (let round = 0; round < config.cardsPerPlayer; round += 1) {
    for (const player of players) player.hand.push(pile.shift()!);
  }
  let starter = pile.shift()!;
  while (!isAnswerRank(starter.rank)) {
    pile.push(starter);
    pile = shuffled(pile, rng);
    starter = pile.shift()!;
  }
  return {
    players, drawPile: pile, discard: [starter], direction: 1, current: starterSeat,
    deadline: now + 15_000, drawCap: config.drawCap, requirement: { kind: 'MATCH_TOP' }, pending: null,
    phase: 'PLAYING', winnerSeat: null, skips: 0, kadiWindow: null,
  };
}

function requirementAllows(state: GameState, card: Card, item: PlayItem): boolean | EngineError {
  const top = state.discard.at(-1)!;
  if (state.pending?.kind === 'DRAW') return ['2', '3', 'JOKER', 'K', 'J', 'A'].includes(card.rank);
  if (state.pending?.kind === 'ANSWER') {
    if (isJoker(card) || isAce(card)) return 'UNSPECIFIED_RULE';
    return (isAnswerRank(card.rank) && card.suit === state.pending.suit) || ((card.rank === 'Q' || card.rank === '8') && sameTop(card, top));
  }
  switch (state.requirement.kind) {
    case 'MATCH_TOP': return sameTop(card, top) || isJoker(card) || isAce(card);
    case 'SUIT': return card.suit === state.requirement.suit || isJoker(card) || isAce(card);
    case 'COLOR': return card.color === state.requirement.color || isJoker(card) || isAce(card);
    case 'REQUEST': {
      if (isAceOfSpades(card)) return true;
      if (card.rank === 'A' && card.suit !== 'S' && item.cancelPart) return true;
      const suitMatch = state.requirement.suit === null || card.suit === state.requirement.suit;
      const rankMatch = state.requirement.rank === null || card.rank === state.requirement.rank;
      return suitMatch && rankMatch;
    }
  }
}

function nextActive(state: GameState, from: number, direction: 1 | -1): number {
  for (let step = 1; step <= state.players.length; step += 1) {
    const seat = (from + direction * step + state.players.length * 2) % state.players.length;
    if (state.players[seat]!.status === 'ACTIVE') return seat;
  }
  return from;
}

function finishIfOne(state: GameState, events: Event[]): GameState {
  const active = state.players.filter((player) => player.status === 'ACTIVE');
  if (active.length === 1) {
    events.push({ type: 'GAME_OVER', winnerSeat: active[0]!.seat });
    return { ...state, phase: 'FINISHED', winnerSeat: active[0]!.seat };
  }
  if (active.length === 0) {
    events.push({ type: 'GAME_OVER', winnerSeat: null });
    return { ...state, phase: 'FINISHED', winnerSeat: null };
  }
  return state;
}

function discardHandBelowTop(discard: Card[], hand: Card[]): Card[] {
  const top = discard.at(-1);
  if (!top) return [...hand];
  return [...discard.slice(0, -1), ...hand, top];
}

function drawCards(state: GameState, seat: number, count: number, rng: () => number, events: Event[], now: number): GameState | null {
  let drawPile = [...state.drawPile];
  let discard = [...state.discard];
  if (drawPile.length < count && discard.length > 1) {
    const top = discard.pop()!;
    drawPile = shuffled([...drawPile, ...discard], rng);
    discard = [top];
    events.push({ type: 'RESHUFFLED' });
  }
  if (drawPile.length < count) {
    if (state.pending?.kind !== 'DRAW') return null;
    const player = state.players[seat]!;
    let next: GameState = {
      ...state,
      players: state.players.map((candidate) => candidate.seat === seat ? { ...candidate, hand: [], status: 'ELIMINATED' } : candidate),
      drawPile,
      discard: discardHandBelowTop(discard, player.hand),
      pending: null,
    };
    events.push({ type: 'ELIMINATED', seat, reason: 'INSUFFICIENT_PENALTY' });
    const current = nextActive(next, seat, next.direction);
    next = { ...next, current, deadline: now + 15_000, skips: 0, kadiWindow: null };
    return next;
  }
  const drawn = drawPile.splice(0, count);
  const players = state.players.map((player) => player.seat === seat ? { ...player, hand: [...player.hand, ...drawn] } : player);
  let next: GameState = { ...state, players, drawPile, discard, pending: null };
  const player = next.players[seat]!;
  if (player.hand.length > next.drawCap) {
    const hand = [...player.hand];
    next = { ...next, players: next.players.map((p) => p.seat === seat ? { ...p, hand: [], status: 'ELIMINATED' } : p), discard: discardHandBelowTop(next.discard, hand) };
    events.push({ type: 'ELIMINATED', seat });
  }
  if (next.kadiWindow?.callerSeat === seat) next = { ...next, players: next.players.map((p) => p.seat === seat ? { ...p, kadiCalled: false } : p), kadiWindow: null };
  const current = nextActive(next, seat, next.direction);
  next = { ...next, current, deadline: now + 15_000, skips: 0, kadiWindow: null };
  return next;
}

function applyOne(state: GameState, seat: number, item: PlayItem, events: Event[]): { state: GameState; error?: EngineError } {
  const player = state.players[seat]!;
  const index = player.hand.findIndex((card) => card.id === item.cardId);
  if (index < 0) return { state, error: 'CARD_NOT_IN_HAND' };
  const card = player.hand[index]!;
  const allowed = requirementAllows(state, card, item);
  if (allowed === 'UNSPECIFIED_RULE') return { state, error: allowed };
  if (!allowed) return { state, error: 'ILLEGAL_PLAY' };
  const parameterError = playItemParameterError(state, seat, card, item);
  if (parameterError) return { state, error: parameterError };

  const hand = [...player.hand]; hand.splice(index, 1);
  let next: GameState = { ...state, players: state.players.map((p) => p.seat === seat ? { ...p, hand } : p), discard: [...state.discard, card] };
  const wasRequest = state.requirement.kind === 'REQUEST';
  if (wasRequest && !(card.rank === 'A' && item.cancelPart) && !isAceOfSpades(card)) next = { ...next, requirement: { kind: 'MATCH_TOP' } };
  if (card.rank === '2' || card.rank === '3' || isJoker(card)) {
    const amount = card.rank === '2' ? 2 : card.rank === '3' ? 3 : 5;
    const total = (state.pending?.kind === 'DRAW' ? state.pending.total : 0) + amount;
    next = { ...next, pending: { kind: 'DRAW', total }, requirement: isJoker(card) ? { kind: 'COLOR', color: card.color } : { kind: 'MATCH_TOP' } };
    events.push({ type: 'PENALTY_ADDED', total });
  } else if (card.rank === 'K') {
    next = { ...next, direction: state.direction === 1 ? -1 : 1, requirement: { kind: 'MATCH_TOP' } };
    events.push({ type: 'DIRECTION_REVERSED' });
  } else if (card.rank === 'J') {
    next = { ...next, requirement: { kind: 'MATCH_TOP' }, skips: state.pending?.kind === 'DRAW' ? state.skips : state.skips + 1 };
  } else if (isAce(card) && !isAceOfSpades(card)) {
    if (wasRequest && state.requirement.kind === 'REQUEST') {
      const req = state.requirement;
      const requirement: Requirement = item.cancelPart === 'SUIT' ? { kind: 'REQUEST', suit: null, rank: req.rank } : { kind: 'REQUEST', suit: req.suit, rank: null };
      next = { ...next, pending: null, requirement: requirement.kind === 'REQUEST' && requirement.suit === null && requirement.rank === null ? { kind: 'SUIT', suit: card.suit! } : requirement };
    } else {
      if (state.pending?.kind === 'DRAW') events.push({ type: 'PENALTY_CANCELLED', seat });
      next = { ...next, pending: null, requirement: { kind: 'SUIT', suit: item.chosenSuit ?? card.suit! } };
    }
  } else if (isAceOfSpades(card)) {
    if (state.pending?.kind === 'DRAW') events.push({ type: 'PENALTY_CANCELLED', seat });
    if (!item.request) return { state, error: 'MISSING_PARAM' };
    next = { ...next, pending: null, requirement: { kind: 'REQUEST', suit: item.request.suit, rank: item.request.rank } };
  } else if (card.rank === 'Q' || card.rank === '8') {
    next = { ...next, requirement: { kind: 'MATCH_TOP' }, pending: { kind: 'ANSWER', suit: card.suit! } };
  } else if (state.pending?.kind === 'ANSWER' && isAnswerRank(card.rank)) {
    next = { ...next, pending: null, requirement: { kind: 'MATCH_TOP' } };
  } else {
    next = { ...next, requirement: { kind: 'MATCH_TOP' } };
  }
  return { state: next };
}

const SUIT_VALUES: Suit[] = ['H', 'D', 'S', 'C'];
function playItemParameterError(state: GameState, seat: number, card: Card, item: PlayItem): EngineError | null {
  const hasSuit = item.chosenSuit !== undefined;
  const hasRequest = item.request !== undefined;
  const hasCancel = item.cancelPart !== undefined;
  if (card.rank !== 'A') return hasSuit || hasRequest || hasCancel ? 'ILLEGAL_PLAY' : null;
  if (isAceOfSpades(card)) {
    if (hasSuit || hasCancel) return 'ILLEGAL_PLAY';
    if (!item.request) return 'MISSING_PARAM';
    if (!SUIT_VALUES.includes(item.request.suit) || !isNormalRank(item.request.rank) ||
        !state.players[seat]!.hand.some((held) => held.id !== card.id && held.suit === item.request!.suit && held.rank === item.request!.rank && isNormal(held))) return 'ILLEGAL_PLAY';
    return null;
  }
  if (hasRequest) return 'ILLEGAL_PLAY';
  if (state.pending?.kind === 'DRAW') return hasSuit || hasCancel ? 'ILLEGAL_PLAY' : null;
  if (state.requirement.kind === 'REQUEST') {
    if (hasSuit) return 'ILLEGAL_PLAY';
    if (!item.cancelPart) return 'MISSING_PARAM';
    if (item.cancelPart !== 'SUIT' && item.cancelPart !== 'RANK') return 'ILLEGAL_PLAY';
    if (item.cancelPart === 'SUIT' ? state.requirement.suit === null : state.requirement.rank === null) return 'ILLEGAL_PLAY';
    return null;
  }
  if (hasCancel) return 'ILLEGAL_PLAY';
  if (!item.chosenSuit) return 'MISSING_PARAM';
  return SUIT_VALUES.includes(item.chosenSuit) ? null : 'ILLEGAL_PLAY';
}

export function legalCardIds(state: GameState, seat: number): string[] {
  if (state.phase !== 'PLAYING' || seat !== state.current || state.players[seat]?.status !== 'ACTIVE') return [];
  const hand = state.players[seat]!.hand;
  return hand.filter((card) => {
    if (isAceOfSpades(card) && !hand.some((held) => held.id !== card.id && isNormal(held))) return false;
    const result = requirementAllows(state, card, { cardId: card.id, request: { suit: 'H', rank: 'A' }, cancelPart: 'SUIT' });
    return result === true;
  }).map((card) => card.id);
}

function isRecord(value: unknown): value is Record<string, unknown> { return typeof value === 'object' && value !== null; }
function isSuitValue(value: unknown): value is Suit { return typeof value === 'string' && SUIT_VALUES.includes(value as Suit); }
function isRankValue(value: unknown): value is Rank { return typeof value === 'string' && ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'JOKER'].includes(value); }
function isValidState(value: unknown): value is GameState {
  if (!isRecord(value) || !Array.isArray(value.players) || !Array.isArray(value.drawPile) || !Array.isArray(value.discard) || value.discard.length === 0) return false;
  const state = value as unknown as GameState;
  if (state.players.length < 2 || state.players.length > 7 || !Number.isInteger(state.current) || state.current < 0 || state.current >= state.players.length || !['PLAYING', 'FINISHED'].includes(state.phase)) return false;
  if (state.phase === 'PLAYING' && (state.players[state.current]?.status !== 'ACTIVE' || state.winnerSeat !== null)) return false;
  if (state.direction !== 1 && state.direction !== -1 || !Number.isFinite(state.deadline) || !Number.isInteger(state.drawCap) || state.drawCap < 1 || state.drawCap > 10 || !Number.isInteger(state.skips) || state.skips < 0) return false;
  if (!state.players.every((player, seat) => isRecord(player) && player.seat === seat && typeof player.id === 'string' && Array.isArray(player.hand) && ['ACTIVE', 'ELIMINATED', 'REMOVED'].includes(player.status) && Number.isInteger(player.timeouts) && player.timeouts >= 0 && typeof player.kadiCalled === 'boolean')) return false;
  if (new Set(state.players.map((player) => player.id)).size !== state.players.length) return false;
  if (state.winnerSeat !== null && (!Number.isInteger(state.winnerSeat) || state.winnerSeat < 0 || state.winnerSeat >= state.players.length || state.players[state.winnerSeat]?.status !== 'ACTIVE')) return false;
  if (state.pending !== null && !(isRecord(state.pending) && ((state.pending.kind === 'DRAW' && Number.isSafeInteger(state.pending.total) && Number(state.pending.total) > 0) || (state.pending.kind === 'ANSWER' && isSuitValue(state.pending.suit))))) return false;
  if (!isRecord(state.requirement)) return false;
  if (!(state.requirement.kind === 'MATCH_TOP' || (state.requirement.kind === 'SUIT' && isSuitValue(state.requirement.suit)) ||
      (state.requirement.kind === 'COLOR' && (state.requirement.color === 'R' || state.requirement.color === 'B')) ||
      (state.requirement.kind === 'REQUEST' && (state.requirement.suit === null || isSuitValue(state.requirement.suit)) && (state.requirement.rank === null || (isRankValue(state.requirement.rank) && state.requirement.rank !== 'JOKER'))))) return false;
  if (state.kadiWindow !== null && !(isRecord(state.kadiWindow) && Number.isInteger(state.kadiWindow.callerSeat) && Number(state.kadiWindow.callerSeat) >= 0 && Number(state.kadiWindow.callerSeat) < state.players.length && Number.isInteger(state.kadiWindow.nextSeat) && Number(state.kadiWindow.nextSeat) >= 0 && Number(state.kadiWindow.nextSeat) < state.players.length)) return false;
  const cards: unknown[] = [...state.players.flatMap((player) => player.hand), ...state.drawPile, ...state.discard];
  if (cards.length !== 54 || !cards.every(isRecord) || new Set(cards.map((card) => card.id)).size !== 54) return false;
  const expected = new Map(makeDeck().map((card) => [card.id, card]));
  return cards.every((card) => {
    if (typeof card.id !== 'string') return false;
    const canonical = expected.get(card.id);
    return canonical !== undefined && card.rank === canonical.rank && card.suit === canonical.suit && card.color === canonical.color;
  });
}
function isValidAction(value: unknown): value is Action {
  if (!isRecord(value) || !Number.isInteger(value.seat)) return false;
  if (value.type === 'PLAY') return Object.keys(value).every((key) => ['type', 'seat', 'items'].includes(key)) && Array.isArray(value.items) && value.items.every((item) =>
    isRecord(item) && Object.keys(item).every((key) => ['cardId', 'chosenSuit', 'request', 'cancelPart'].includes(key)) && typeof item.cardId === 'string' &&
    (item.chosenSuit === undefined || typeof item.chosenSuit === 'string') &&
    (item.cancelPart === undefined || typeof item.cancelPart === 'string') &&
    (item.request === undefined || (isRecord(item.request) && Object.keys(item.request).every((key) => ['suit', 'rank'].includes(key)) && typeof item.request.suit === 'string' && typeof item.request.rank === 'string')));
  return ['DRAW', 'FORFEIT_PENALTY', 'CALL_KADI', 'TIMEOUT', 'LEAVE'].includes(String(value.type)) && Object.keys(value).every((key) => ['type', 'seat'].includes(key));
}

export function applyAction(state: GameState, action: Action, now: number, rng: () => number): ActionResult {
  if (!isValidState(state) || !isValidAction(action) || !Number.isFinite(now) || typeof rng !== 'function') return { ok: false, error: 'UNSPECIFIED_RULE' };
  if (action.seat < 0 || action.seat >= state.players.length) return { ok: false, error: 'UNSPECIFIED_RULE' };
  if (action.type === 'LEAVE') {
    const leaving = state.players[action.seat]!;
    if (state.phase !== 'PLAYING' || leaving.status !== 'ACTIVE') return { ok: false, error: 'ILLEGAL_PLAY' };
    if (state.players.filter((candidate) => candidate.status === 'ACTIVE').length <= 1) return { ok: false, error: 'UNSPECIFIED_RULE' };
    const hand = leaving.hand;
    let next: GameState = {
      ...state,
      players: state.players.map((candidate) => candidate.seat === action.seat ? { ...candidate, hand: [], status: 'REMOVED', kadiCalled: false } : candidate),
      discard: discardHandBelowTop(state.discard, hand),
    };
    const events: Event[] = [{ type: 'REMOVED', seat: action.seat, reason: 'LEFT' }];
    if (action.seat === state.current) next = { ...next, current: nextActive(next, action.seat, next.direction), pending: null, deadline: now + 15_000 };
    next = finishIfOne(next, events);
    return { ok: true, state: next, events };
  }
  if (state.phase === 'FINISHED') return { ok: false, error: 'GAME_FINISHED' };
  const player = state.players[action.seat];
  if (!player || player.status !== 'ACTIVE') return { ok: false, error: 'NOT_YOUR_TURN' };
  if (action.type === 'CALL_KADI') {
    if (!state.kadiWindow || state.kadiWindow.callerSeat !== action.seat || action.seat === state.current) return { ok: false, error: 'KADI_WINDOW_CLOSED' };
    const players = state.players.map((p) => p.seat === action.seat ? { ...p, kadiCalled: true } : p);
    return { ok: true, state: { ...state, players }, events: [{ type: 'KADI_CALLED', seat: action.seat }] };
  }
  if (action.seat !== state.current) return { ok: false, error: 'NOT_YOUR_TURN' };
  if (action.type === 'TIMEOUT' && now < state.deadline) return { ok: false, error: 'TIMEOUT_NOT_DUE' };
  const events: Event[] = [];
  let base = state;
  if (state.kadiWindow && state.kadiWindow.nextSeat === action.seat) base = { ...state, kadiWindow: null };
  if (action.type === 'FORFEIT_PENALTY') {
    if (base.pending?.kind !== 'DRAW' || legalCardIds(base, action.seat).length > 0) return { ok: false, error: 'ILLEGAL_PLAY' };
    const hand = base.players[action.seat]!.hand;
    let next: GameState = {
      ...base,
      players: base.players.map((candidate) => candidate.seat === action.seat ? { ...candidate, hand: [], status: 'ELIMINATED', kadiCalled: false } : candidate),
      discard: discardHandBelowTop(base.discard, hand),
      pending: null,
      current: nextActive(base, action.seat, base.direction),
      deadline: now + 15_000,
      skips: 0,
      kadiWindow: null,
    };
    events.push({ type: 'ELIMINATED', seat: action.seat, reason: 'NO_PENALTY_COUNTER' });
    next = finishIfOne(next, events);
    return { ok: true, state: next, events };
  }
  if (action.type === 'PLAY') {
    if (action.items.length === 0) return { ok: false, error: 'MISSING_PARAM' };
    let working = base;
    for (const item of action.items) {
      const result = applyOne(working, action.seat, item, events);
      if (result.error) return { ok: false, error: result.error };
      working = result.state;
    }
    const after = working.players[action.seat]!;
    if (after.hand.length === 0 && (!after.kadiCalled || action.items.some((item) => !isNormal(working.discard.find((card) => card.id === item.cardId)!)))) return { ok: false, error: 'FINISH_NOT_ALLOWED' };
    if (after.hand.length === 0) {
      const done = { ...working, phase: 'FINISHED' as const, winnerSeat: action.seat, current: action.seat };
      events.push({ type: 'GAME_OVER', winnerSeat: action.seat });
      return { ok: true, state: done, events };
    }
    if (working.pending?.kind === 'ANSWER') return { ok: true, state: working, events };
    const nextSeat = nextActive(working, action.seat, working.direction);
    const finalSeat = working.skips ? advanceActive(working, nextSeat, working.direction, working.skips, events) : nextSeat;
    const caller = working.players[action.seat]!;
    const next = { ...working, current: finalSeat, deadline: now + 15_000, skips: 0, kadiWindow: caller.hand.length === 1 ? { callerSeat: action.seat, nextSeat: finalSeat } : null };
    return { ok: true, state: next, events };
  }
  if (action.type === 'DRAW' || action.type === 'TIMEOUT') {
    let count = base.pending?.kind === 'DRAW' ? base.pending.total : 1;
    if (base.pending?.kind === 'ANSWER') count = 1;
    const drawn = drawCards(base, action.seat, count, rng, events, now);
    if (!drawn) return { ok: false, error: 'UNSPECIFIED_RULE' };
    let next = drawn;
    if (action.type === 'TIMEOUT') {
      const timeouts = player.timeouts + 1;
      const removeForTimeout = timeouts >= 3 && next.players[action.seat]!.status === 'ACTIVE';
      next = { ...next, players: next.players.map((p) => p.seat === action.seat ? { ...p, timeouts, status: removeForTimeout ? 'REMOVED' : p.status } : p) };
      if (removeForTimeout) {
        const removedHand = next.players[action.seat]!.hand;
        next = { ...next, players: next.players.map((p) => p.seat === action.seat ? { ...p, hand: [] } : p), discard: discardHandBelowTop(next.discard, removedHand) };
        events.push({ type: 'REMOVED', seat: action.seat, reason: 'TIMEOUTS' });
        if (next.phase === 'PLAYING') next = { ...next, current: nextActive(next, action.seat, next.direction) };
      }
    }
    next = finishIfOne(next, events);
    return { ok: true, state: next, events };
  }
  return { ok: false, error: 'UNSPECIFIED_RULE' };
}

function advanceActive(state: GameState, from: number, direction: 1 | -1, count: number, events: Event[]): number {
  let current = from;
  for (let i = 0; i < count; i += 1) {
    events.push({ type: 'SKIPPED', seat: current });
    current = nextActive(state, current, direction);
  }
  return current;
}

export function viewFor(state: GameState, seat: number): GameView {
  const topCard = state.discard.at(-1);
  if (!topCard || !state.players[seat]) throw new RangeError('Invalid seat or empty discard');
  return {
    players: state.players.map((player) => ({ seat: player.seat, hand: player.seat === seat ? [...player.hand] : [], handCount: player.hand.length, status: player.status, timeouts: player.timeouts })),
    drawPileCount: state.drawPile.length,
    discardCount: state.discard.length,
    topCard, requirement: state.requirement, pending: state.pending, direction: state.direction, current: state.current,
    deadline: state.deadline, phase: state.phase, winnerSeat: state.winnerSeat,
  };
}
