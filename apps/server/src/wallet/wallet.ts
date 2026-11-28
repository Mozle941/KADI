import type { Pool, PoolClient, QueryResult } from 'pg';

export type WalletErrorCode = 'INVALID_AMOUNT' | 'CONFLICT' | 'UNSPECIFIED_RULE';
export type EscrowFailure = { ok: false; error: { code: 'INSUFFICIENT_FUNDS'; userIds: string[] } | { code: 'INVALID_AMOUNT' | 'CONFLICT' | 'UNSPECIFIED_RULE' } };
export type EscrowResult = { ok: true; pot: number; balances: Record<string, number> } | EscrowFailure;
export type SettleResult =
  | { ok: true; pot: number; winnerBalance: number; roomPoints: number }
  | { ok: false; error: { code: 'GAME_NOT_FOUND' | 'WINNER_NOT_IN_GAME' | 'CONFLICT' | 'UNSPECIFIED_RULE' } };
export type RefundResult =
  | { ok: true; refunded: true }
  | { ok: true; refunded: false }
  | { ok: false; error: { code: 'GAME_NOT_FOUND' | 'CONFLICT' | 'UNSPECIFIED_RULE' } };
export type EscrowedGame = { gameId: string; roomId: string; userIds: string[]; buyIn: number; pot: number };

export interface WalletService {
  grant(input: { userId: string; amount: number; idempotencyKey: string }): Promise<{ balance: number }>;
  getBalance(userId: string): Promise<number>;
  escrowGame(input: { gameId: string; roomId: string; userIds: string[]; buyIn: number }): Promise<EscrowResult>;
  settleGame(input: { gameId: string; winnerUserId: string }): Promise<SettleResult>;
  getRoomPoints(roomId: string): Promise<Record<string, number>>;
  listEscrowedGames(): Promise<EscrowedGame[]>;
  refundGame(gameId: string): Promise<RefundResult>;
}

type GameStatus = 'ESCROWED' | 'SETTLED' | 'REFUNDED';
type GameRecord = EscrowedGame & { status: GameStatus; winnerUserId: string | null };
type LedgerEntry = { userId: string; gameId: string | null; type: 'GRANT' | 'BUY_IN' | 'PAYOUT' | 'REFUND'; amount: number; balanceAfter: number; idempotencyKey: string | null };
type Account = { balance: number; ledger: LedgerEntry[] };

function validPositiveInteger(value: number): boolean {
  return Number.isSafeInteger(value) && value > 0;
}

export class InMemoryWallet implements WalletService {
  private readonly accounts = new Map<string, Account>();
  private readonly games = new Map<string, GameRecord>();
  private readonly roomPoints = new Map<string, Map<string, number>>();
  private readonly grantKeys = new Map<string, { userId: string; balance: number }>();
  private readonly locks = new Map<string, Promise<void>>();
  private readonly initialBalance: number;

  constructor(initialBalance = 1_000) {
    if (!Number.isSafeInteger(initialBalance) || initialBalance < 0) throw new RangeError('initialBalance must be a non-negative safe integer');
    this.initialBalance = initialBalance;
  }

  private ensureAccount(userId: string): Account {
    let account = this.accounts.get(userId);
    if (!account) {
      account = { balance: this.initialBalance, ledger: [] };
      this.accounts.set(userId, account);
      if (this.initialBalance > 0) account.ledger.push({ userId, gameId: null, type: 'GRANT', amount: this.initialBalance, balanceAfter: this.initialBalance, idempotencyKey: null });
    }
    return account;
  }

  private async withLocks<T>(keys: string[], action: () => T | Promise<T>): Promise<T> {
    const ordered = [...new Set(keys)].sort();
    const releases: Array<() => void> = [];
    for (const key of ordered) {
      const previous = this.locks.get(key) ?? Promise.resolve();
      let release!: () => void;
      const current = new Promise<void>((resolve) => { release = resolve; });
      this.locks.set(key, current);
      await previous;
      releases.push(() => {
        release();
        if (this.locks.get(key) === current) this.locks.delete(key);
      });
    }
    try { return await action(); } finally { for (const release of releases.reverse()) release(); }
  }

  async grant(input: { userId: string; amount: number; idempotencyKey: string }): Promise<{ balance: number }> {
    if (!validPositiveInteger(input.amount)) throw new WalletOperationError('INVALID_AMOUNT');
    return this.withLocks([`account:${input.userId}`, `grant:${input.idempotencyKey}`], () => {
      const prior = this.grantKeys.get(input.idempotencyKey);
      if (prior) {
        if (prior.userId !== input.userId) throw new WalletOperationError('CONFLICT');
        return { balance: prior.balance };
      }
      const account = this.ensureAccount(input.userId);
      const balance = account.balance + input.amount;
      if (!Number.isSafeInteger(balance)) throw new WalletOperationError('INVALID_AMOUNT');
      account.balance = balance;
      account.ledger.push({ userId: input.userId, gameId: null, type: 'GRANT', amount: input.amount, balanceAfter: balance, idempotencyKey: input.idempotencyKey });
      this.grantKeys.set(input.idempotencyKey, { userId: input.userId, balance });
      return { balance };
    });
  }

  async getBalance(userId: string): Promise<number> {
    return this.withLocks([`account:${userId}`], () => this.ensureAccount(userId).balance);
  }

  async escrowGame(input: { gameId: string; roomId: string; userIds: string[]; buyIn: number }): Promise<EscrowResult> {
    if (!Number.isSafeInteger(input.buyIn) || input.buyIn < 200 || input.buyIn > 10_000 || input.userIds.length < 2 || new Set(input.userIds).size !== input.userIds.length) return { ok: false, error: { code: 'INVALID_AMOUNT' } };
    const pot = input.buyIn * input.userIds.length;
    if (!Number.isSafeInteger(pot)) return { ok: false, error: { code: 'INVALID_AMOUNT' } };
    return this.withLocks(input.userIds.map((id) => `account:${id}`).concat(`game:${input.gameId}`), () => {
      const prior = this.games.get(input.gameId);
      if (prior) {
        if (prior.roomId !== input.roomId || prior.buyIn !== input.buyIn || prior.userIds.length !== input.userIds.length || prior.userIds.some((id) => !input.userIds.includes(id))) return { ok: false, error: { code: 'CONFLICT' } };
        if (prior.status === 'REFUNDED') return { ok: false, error: { code: 'CONFLICT' } };
        const balances: Record<string, number> = {};
        for (const id of prior.userIds) {
          const buyIn = this.ensureAccount(id).ledger.find((entry) => entry.gameId === input.gameId && entry.type === 'BUY_IN');
          if (!buyIn) return { ok: false, error: { code: 'UNSPECIFIED_RULE' } };
          balances[id] = buyIn.balanceAfter;
        }
        return { ok: true, pot: prior.pot, balances };
      }
      const accounts = input.userIds.map((id) => this.ensureAccount(id));
      const short = input.userIds.filter((_, index) => accounts[index]!.balance < input.buyIn);
      if (short.length > 0) return { ok: false, error: { code: 'INSUFFICIENT_FUNDS', userIds: short } };
      const balances: Record<string, number> = {};
      input.userIds.forEach((id, index) => {
        const account = accounts[index]!;
        account.balance -= input.buyIn;
        balances[id] = account.balance;
        account.ledger.push({ userId: id, gameId: input.gameId, type: 'BUY_IN', amount: -input.buyIn, balanceAfter: account.balance, idempotencyKey: null });
      });
      this.games.set(input.gameId, { gameId: input.gameId, roomId: input.roomId, userIds: [...input.userIds], buyIn: input.buyIn, pot, status: 'ESCROWED', winnerUserId: null });
      return { ok: true, pot, balances };
    });
  }

  async settleGame(input: { gameId: string; winnerUserId: string }): Promise<SettleResult> {
    return this.withLocks([`game:${input.gameId}`, `account:${input.winnerUserId}`], () => {
      const game = this.games.get(input.gameId);
      if (!game) return { ok: false, error: { code: 'GAME_NOT_FOUND' } };
      if (!game.userIds.includes(input.winnerUserId)) return { ok: false, error: { code: 'WINNER_NOT_IN_GAME' } };
      if (game.status === 'REFUNDED') return { ok: false, error: { code: 'CONFLICT' } };
      if (game.status === 'SETTLED') {
        if (game.winnerUserId !== input.winnerUserId) return { ok: false, error: { code: 'CONFLICT' } };
        const points = this.roomPoints.get(game.roomId)?.get(input.winnerUserId) ?? 0;
        return { ok: true, pot: game.pot, winnerBalance: this.ensureAccount(input.winnerUserId).balance, roomPoints: points };
      }
      const account = this.ensureAccount(input.winnerUserId);
      const balance = account.balance + game.pot;
      if (!Number.isSafeInteger(balance)) return { ok: false, error: { code: 'UNSPECIFIED_RULE' } };
      account.balance = balance;
      account.ledger.push({ userId: input.winnerUserId, gameId: input.gameId, type: 'PAYOUT', amount: game.pot, balanceAfter: balance, idempotencyKey: null });
      game.status = 'SETTLED';
      game.winnerUserId = input.winnerUserId;
      const pointsByUser = this.roomPoints.get(game.roomId) ?? new Map<string, number>();
      const points = (pointsByUser.get(input.winnerUserId) ?? 0) + 3;
      pointsByUser.set(input.winnerUserId, points);
      this.roomPoints.set(game.roomId, pointsByUser);
      return { ok: true, pot: game.pot, winnerBalance: balance, roomPoints: points };
    });
  }

  async getRoomPoints(roomId: string): Promise<Record<string, number>> {
    const result: Record<string, number> = {};
    for (const [userId, points] of this.roomPoints.get(roomId) ?? []) result[userId] = points;
    return result;
  }

  async listEscrowedGames(): Promise<EscrowedGame[]> {
    return [...this.games.values()].filter((game) => game.status === 'ESCROWED').map(({ gameId, roomId, userIds, buyIn, pot }) => ({ gameId, roomId, userIds: [...userIds], buyIn, pot }));
  }

  async refundGame(gameId: string): Promise<RefundResult> {
    const game = this.games.get(gameId);
    if (!game) return { ok: false, error: { code: 'GAME_NOT_FOUND' } };
    return this.withLocks(game.userIds.map((id) => `account:${id}`).concat(`game:${gameId}`), () => {
      const current = this.games.get(gameId);
      if (!current) return { ok: false, error: { code: 'GAME_NOT_FOUND' } };
      if (current.status === 'SETTLED') return { ok: false, error: { code: 'CONFLICT' } };
      if (current.status === 'REFUNDED') return { ok: true, refunded: false };
      for (const id of current.userIds) {
        const account = this.ensureAccount(id);
        const balance = account.balance + current.buyIn;
        if (!Number.isSafeInteger(balance)) return { ok: false, error: { code: 'UNSPECIFIED_RULE' } };
      }
      for (const id of current.userIds) {
        const account = this.ensureAccount(id);
        account.balance += current.buyIn;
        account.ledger.push({ userId: id, gameId, type: 'REFUND', amount: current.buyIn, balanceAfter: account.balance, idempotencyKey: null });
      }
      current.status = 'REFUNDED';
      return { ok: true, refunded: true };
    });
  }

  async ledgerForTesting(userId: string): Promise<ReadonlyArray<LedgerEntry>> {
    return this.accounts.get(userId)?.ledger.map((entry) => ({ ...entry })) ?? [];
  }
}

export class WalletOperationError extends Error {
  readonly code: WalletErrorCode;
  constructor(code: WalletErrorCode) { super(code); this.code = code; }
}

type PgRow = { balance: string | number; user_id?: string; game_id?: string; room_id?: string; buy_in?: string | number; pot?: string | number; status?: GameStatus; winner_user_id?: string | null; points?: number; type?: string };
type PgExecutor = Pick<Pool, 'query' | 'connect'>;
type PgConnection = Pick<PoolClient, 'query' | 'release'>;

export class PostgresWallet implements WalletService {
  constructor(private readonly pool: PgExecutor, private readonly initialBalance = 1_000) {
    if (!Number.isSafeInteger(initialBalance) || initialBalance < 0) throw new RangeError('initialBalance must be a non-negative safe integer');
  }

  private async transaction<T>(run: (client: PgConnection) => Promise<T>): Promise<T> {
    const client = await this.pool.connect();
    try { await client.query('BEGIN'); const result = await run(client); await client.query('COMMIT'); return result; }
    catch (error) { await client.query('ROLLBACK'); throw error; }
    finally { client.release(); }
  }

  private async ensure(client: PgConnection, userId: string): Promise<number> {
    const inserted = await client.query<PgRow>('INSERT INTO wallets (user_id, balance) VALUES ($1, $2) ON CONFLICT (user_id) DO NOTHING RETURNING balance', [userId, this.initialBalance]);
    if (inserted.rowCount === 1 && this.initialBalance > 0) await client.query('INSERT INTO ledger_entries (user_id, type, amount, balance_after) VALUES ($1, \'GRANT\', $2, $2)', [userId, this.initialBalance]);
    const result = await client.query<PgRow>('SELECT balance FROM wallets WHERE user_id = $1', [userId]);
    return numberValue(result.rows[0]?.balance);
  }

  async grant(input: { userId: string; amount: number; idempotencyKey: string }): Promise<{ balance: number }> {
    if (!validPositiveInteger(input.amount)) throw new WalletOperationError('INVALID_AMOUNT');
    return this.transaction(async (client) => {
      await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`grant:${input.idempotencyKey}`]);
      const prior = await client.query<PgRow>('SELECT user_id, balance_after AS balance FROM ledger_entries WHERE idempotency_key = $1', [input.idempotencyKey]);
      if (prior.rowCount) {
        if (prior.rows[0]?.user_id !== input.userId) throw new WalletOperationError('CONFLICT');
        return { balance: numberValue(prior.rows[0]?.balance) };
      }
      await this.ensure(client, input.userId);
      const changed = await client.query<PgRow>('UPDATE wallets SET balance = balance + $2, updated_at = NOW() WHERE user_id = $1 RETURNING balance', [input.userId, input.amount]);
      const balance = numberValue(changed.rows[0]?.balance);
      await client.query('INSERT INTO ledger_entries (user_id, type, amount, balance_after, idempotency_key) VALUES ($1, \'GRANT\', $2, $3, $4)', [input.userId, input.amount, balance, input.idempotencyKey]);
      return { balance };
    });
  }

  async getBalance(userId: string): Promise<number> { return this.transaction((client) => this.ensure(client, userId)); }

  async escrowGame(input: { gameId: string; roomId: string; userIds: string[]; buyIn: number }): Promise<EscrowResult> {
    if (!Number.isSafeInteger(input.buyIn) || input.buyIn < 200 || input.buyIn > 10_000 || input.userIds.length < 2 || new Set(input.userIds).size !== input.userIds.length) return { ok: false, error: { code: 'INVALID_AMOUNT' } };
    const pot = input.buyIn * input.userIds.length;
    if (!Number.isSafeInteger(pot)) return { ok: false, error: { code: 'INVALID_AMOUNT' } };
    return this.transaction(async (client) => {
      await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`game:${input.gameId}`]);
      const old = await client.query<PgRow>('SELECT game_id, room_id, status, buy_in, pot FROM games WHERE game_id = $1 FOR UPDATE', [input.gameId]);
      if (old.rowCount) {
        const players = await client.query<{ user_id: string }>('SELECT user_id FROM game_players WHERE game_id = $1 ORDER BY user_id', [input.gameId]);
        const same = old.rows[0]?.room_id === input.roomId && numberValue(old.rows[0]?.buy_in) === input.buyIn && players.rows.length === input.userIds.length && players.rows.every((row) => input.userIds.includes(row.user_id));
        if (!same || old.rows[0]?.status === 'REFUNDED') return { ok: false, error: { code: 'CONFLICT' } };
        const balances: Record<string, number> = {};
        const ledger = await client.query<PgRow>('SELECT user_id, balance_after AS balance FROM ledger_entries WHERE game_id = $1 AND type = \'BUY_IN\'', [input.gameId]);
        for (const row of ledger.rows) balances[row.user_id!] = numberValue(row.balance);
        return { ok: true, pot: numberValue(old.rows[0]?.pot), balances };
      }
      const sorted = [...input.userIds].sort();
      for (const userId of sorted) await this.ensure(client, userId);
      const locked = await client.query<PgRow>('SELECT user_id, balance FROM wallets WHERE user_id = ANY($1::text[]) ORDER BY user_id FOR UPDATE', [sorted]);
      const insufficient = locked.rows.filter((row) => numberValue(row.balance) < input.buyIn).map((row) => row.user_id!).sort();
      if (insufficient.length) return { ok: false, error: { code: 'INSUFFICIENT_FUNDS', userIds: insufficient } };
      await client.query('INSERT INTO games (game_id, room_id, status, buy_in, pot) VALUES ($1, $2, \'ESCROWED\', $3, $4)', [input.gameId, input.roomId, input.buyIn, pot]);
      for (const userId of sorted) {
        const changed = await client.query<PgRow>('UPDATE wallets SET balance = balance - $2, updated_at = NOW() WHERE user_id = $1 RETURNING balance', [userId, input.buyIn]);
        const balance = numberValue(changed.rows[0]?.balance);
        await client.query('INSERT INTO game_players (game_id, user_id) VALUES ($1, $2)', [input.gameId, userId]);
        await client.query('INSERT INTO ledger_entries (user_id, game_id, type, amount, balance_after) VALUES ($1, $2, \'BUY_IN\', $3, $4)', [userId, input.gameId, -input.buyIn, balance]);
      }
      const balances: Record<string, number> = {};
      for (const userId of input.userIds) balances[userId] = numberValue(locked.rows.find((row) => row.user_id === userId)?.balance) - input.buyIn;
      return { ok: true, pot, balances };
    });
  }

  async settleGame(input: { gameId: string; winnerUserId: string }): Promise<SettleResult> {
    return this.transaction(async (client) => {
      const gameResult = await client.query<PgRow>('SELECT game_id, room_id, status, pot, winner_user_id FROM games WHERE game_id = $1 FOR UPDATE', [input.gameId]);
      if (!gameResult.rowCount) return { ok: false, error: { code: 'GAME_NOT_FOUND' } };
      const game = gameResult.rows[0]!;
      const player = await client.query('SELECT 1 FROM game_players WHERE game_id = $1 AND user_id = $2', [input.gameId, input.winnerUserId]);
      if (!player.rowCount) return { ok: false, error: { code: 'WINNER_NOT_IN_GAME' } };
      if (game.status === 'REFUNDED') return { ok: false, error: { code: 'CONFLICT' } };
      if (game.status === 'SETTLED' && game.winner_user_id !== input.winnerUserId) return { ok: false, error: { code: 'CONFLICT' } };
      if (game.status === 'ESCROWED') {
        await this.ensure(client, input.winnerUserId);
        const balanceResult = await client.query<PgRow>('UPDATE wallets SET balance = balance + $2, updated_at = NOW() WHERE user_id = $1 RETURNING balance', [input.winnerUserId, numberValue(game.pot)]);
        const balance = numberValue(balanceResult.rows[0]?.balance);
        await client.query('INSERT INTO ledger_entries (user_id, game_id, type, amount, balance_after) VALUES ($1, $2, \'PAYOUT\', $3, $4)', [input.winnerUserId, input.gameId, numberValue(game.pot), balance]);
        await client.query('UPDATE games SET status = \'SETTLED\', winner_user_id = $2, settled_at = NOW() WHERE game_id = $1', [input.gameId, input.winnerUserId]);
        await client.query('INSERT INTO room_points (room_id, user_id, points) VALUES ($1, $2, 3) ON CONFLICT (room_id, user_id) DO UPDATE SET points = room_points.points + 3', [game.room_id, input.winnerUserId]);
      }
      const balance = await client.query<PgRow>('SELECT balance FROM wallets WHERE user_id = $1', [input.winnerUserId]);
      const points = await client.query<PgRow>('SELECT points FROM room_points WHERE room_id = $1 AND user_id = $2', [game.room_id, input.winnerUserId]);
      return { ok: true, pot: numberValue(game.pot), winnerBalance: numberValue(balance.rows[0]?.balance), roomPoints: Number(points.rows[0]?.points ?? 0) };
    });
  }

  async getRoomPoints(roomId: string): Promise<Record<string, number>> {
    const result = await this.pool.query<{ user_id: string; points: number }>('SELECT user_id, points FROM room_points WHERE room_id = $1', [roomId]);
    return Object.fromEntries(result.rows.map((row) => [row.user_id, Number(row.points)]));
  }

  async listEscrowedGames(): Promise<EscrowedGame[]> {
    const result = await this.pool.query<PgRow>('SELECT g.game_id, g.room_id, g.buy_in, g.pot, p.user_id FROM games g JOIN game_players p ON p.game_id = g.game_id WHERE g.status = \'ESCROWED\' ORDER BY g.game_id, p.user_id');
    const games = new Map<string, EscrowedGame>();
    for (const row of result.rows) {
      const id = row.game_id!;
      const game = games.get(id) ?? { gameId: id, roomId: row.room_id!, buyIn: numberValue(row.buy_in), pot: numberValue(row.pot), userIds: [] };
      game.userIds.push(row.user_id!);
      games.set(id, game);
    }
    return [...games.values()];
  }

  async refundGame(gameId: string): Promise<RefundResult> {
    return this.transaction(async (client) => {
      const result = await client.query<PgRow>('SELECT game_id, status, buy_in FROM games WHERE game_id = $1 FOR UPDATE', [gameId]);
      if (!result.rowCount) return { ok: false, error: { code: 'GAME_NOT_FOUND' } };
      const game = result.rows[0]!;
      if (game.status === 'REFUNDED') return { ok: true, refunded: false };
      if (game.status === 'SETTLED') return { ok: false, error: { code: 'CONFLICT' } };
      const players = await client.query<{ user_id: string }>('SELECT user_id FROM game_players WHERE game_id = $1 ORDER BY user_id', [gameId]);
      for (const { user_id: userId } of players.rows) {
        await this.ensure(client, userId);
        const update = await client.query<PgRow>('UPDATE wallets SET balance = balance + $2, updated_at = NOW() WHERE user_id = $1 RETURNING balance', [userId, numberValue(game.buy_in)]);
        await client.query('INSERT INTO ledger_entries (user_id, game_id, type, amount, balance_after) VALUES ($1, $2, \'REFUND\', $3, $4)', [userId, gameId, numberValue(game.buy_in), numberValue(update.rows[0]?.balance)]);
      }
      await client.query('UPDATE games SET status = \'REFUNDED\' WHERE game_id = $1', [gameId]);
      return { ok: true, refunded: true };
    });
  }
}

function numberValue(value: string | number | undefined): number {
  const number = Number(value);
  if (!Number.isSafeInteger(number)) throw new WalletOperationError('UNSPECIFIED_RULE');
  return number;
}
