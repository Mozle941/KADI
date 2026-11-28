import { afterEach, describe, expect, it } from 'vitest';
import { InMemoryWallet, PostgresWallet, WalletOperationError, type WalletService } from '../src/wallet/wallet.js';

type TestLedgerEntry = { userId: string; gameId: string | null; type: string; amount: number; balanceAfter: number };
type WalletHarness = { wallet: WalletService; readLedger(): Promise<TestLedgerEntry[]>; close(): Promise<void> };
const factories: Array<{ name: string; create(): Promise<WalletHarness> }> = [
  { name: 'memory', async create() {
    const wallet = new InMemoryWallet();
    return { wallet, readLedger: async () => (await Promise.all(['a', 'b', 'new-user'].map((userId) => wallet.ledgerForTesting(userId)))).flat().map((entry) => ({ userId: entry.userId, gameId: entry.gameId, type: entry.type, amount: entry.amount, balanceAfter: entry.balanceAfter })), close: async () => undefined };
  } },
];

if (process.env.TEST_DATABASE_URL) {
  factories.push({ name: 'postgres', async create() {
    const { Pool } = await import('pg');
    const pool = new Pool({ connectionString: process.env.TEST_DATABASE_URL! });
    await pool.query('DROP TABLE IF EXISTS room_points, ledger_entries, game_players, games, wallets CASCADE');
    await pool.query(`CREATE TABLE wallets (user_id TEXT PRIMARY KEY, balance BIGINT NOT NULL CHECK (balance >= 0), updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW());
      CREATE TABLE games (game_id TEXT PRIMARY KEY, room_id TEXT NOT NULL, status TEXT NOT NULL CHECK (status IN ('ESCROWED','SETTLED','REFUNDED')), buy_in BIGINT NOT NULL, pot BIGINT NOT NULL, winner_user_id TEXT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), settled_at TIMESTAMPTZ NULL);
      CREATE TABLE game_players (game_id TEXT NOT NULL REFERENCES games(game_id), user_id TEXT NOT NULL, PRIMARY KEY (game_id,user_id));
      CREATE TABLE ledger_entries (id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY, user_id TEXT NOT NULL, game_id TEXT NULL REFERENCES games(game_id), type TEXT NOT NULL CHECK (type IN ('GRANT','BUY_IN','PAYOUT','REFUND')), amount BIGINT NOT NULL, balance_after BIGINT NOT NULL CHECK (balance_after >= 0), idempotency_key TEXT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW());
      CREATE UNIQUE INDEX ledger_game_user_type_unique ON ledger_entries (game_id,user_id,type) WHERE game_id IS NOT NULL;
      CREATE UNIQUE INDEX ledger_idempotency_key_unique ON ledger_entries (idempotency_key) WHERE idempotency_key IS NOT NULL;
      CREATE TABLE room_points (room_id TEXT NOT NULL, user_id TEXT NOT NULL, points INTEGER NOT NULL, PRIMARY KEY (room_id,user_id));`);
    return {
      wallet: new PostgresWallet(pool),
      readLedger: async () => {
        const result = await pool.query<{ user_id: string; game_id: string | null; type: string; amount: string | number; balance_after: string | number }>('SELECT user_id, game_id, type, amount, balance_after FROM ledger_entries ORDER BY id');
        return result.rows.map((entry) => ({ userId: entry.user_id, gameId: entry.game_id, type: entry.type, amount: Number(entry.amount), balanceAfter: Number(entry.balance_after) }));
      },
      close: async () => { await pool.query('DROP TABLE IF EXISTS room_points, ledger_entries, game_players, games, wallets CASCADE'); await pool.end(); },
    };
  } });
}

describe.each(factories)('$name WalletService contract', (factory) => {
  let current: WalletHarness | null = null;
  afterEach(async () => { if (current) await current.close(); current = null; });
  async function setup(): Promise<WalletService> { current = await factory.create(); return current.wallet; }

  it('grants once per key and rejects invalid grant amounts', async () => {
    const wallet = await setup();
    expect(await wallet.grant({ userId: 'a', amount: 250, idempotencyKey: 'g1' })).toEqual({ balance: 1_250 });
    expect(await wallet.grant({ userId: 'a', amount: 250, idempotencyKey: 'g1' })).toEqual({ balance: 1_250 });
    expect(await wallet.grant({ userId: 'new-user', amount: 20, idempotencyKey: 'initial:new-user' })).toEqual({ balance: 1_020 });
    const collisions = await Promise.allSettled([
      wallet.grant({ userId: 'left', amount: 1, idempotencyKey: 'shared-key' }),
      wallet.grant({ userId: 'right', amount: 1, idempotencyKey: 'shared-key' }),
    ]);
    expect(collisions.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    expect(collisions.filter((result) => result.status === 'rejected')).toHaveLength(1);
    await expect(wallet.grant({ userId: 'a', amount: 0, idempotencyKey: 'bad' })).rejects.toMatchObject({ code: 'INVALID_AMOUNT' });
  });

  it('escrows atomically, lists every short user, and is idempotent/conflict-safe', async () => {
    const wallet = await setup();
    expect(await wallet.escrowGame({ gameId: 'below-min', roomId: 'r', userIds: ['a', 'b'], buyIn: 199 })).toMatchObject({ ok: false, error: { code: 'INVALID_AMOUNT' } });
    expect(await wallet.escrowGame({ gameId: 'above-max', roomId: 'r', userIds: ['a', 'b'], buyIn: 10_001 })).toMatchObject({ ok: false, error: { code: 'INVALID_AMOUNT' } });
    await wallet.grant({ userId: 'short1', amount: 1, idempotencyKey: 's1' });
    await wallet.grant({ userId: 'short2', amount: 2, idempotencyKey: 's2' });
    expect(await wallet.escrowGame({ gameId: 'poor', roomId: 'r', userIds: ['short1', 'short2'], buyIn: 2_000 })).toEqual({ ok: false, error: { code: 'INSUFFICIENT_FUNDS', userIds: ['short1', 'short2'] } });
    expect(await wallet.getBalance('short1')).toBe(1_001);
    expect(await wallet.escrowGame({ gameId: 'dup', roomId: 'r', userIds: ['a', 'a'], buyIn: 200 })).toMatchObject({ ok: false, error: { code: 'INVALID_AMOUNT' } });
    const first = await wallet.escrowGame({ gameId: 'g', roomId: 'r', userIds: ['a', 'b'], buyIn: 200 });
    expect(first).toMatchObject({ ok: true, pot: 400 });
    expect(await wallet.escrowGame({ gameId: 'g', roomId: 'r', userIds: ['b', 'a'], buyIn: 200 })).toEqual(first);
    expect(await wallet.escrowGame({ gameId: 'g', roomId: 'other', userIds: ['a', 'b'], buyIn: 200 })).toMatchObject({ ok: false, error: { code: 'CONFLICT' } });
  });

  it('settles once, awards room points once, and validates winners', async () => {
    const wallet = await setup();
    await expect(wallet.settleGame({ gameId: 'missing', winnerUserId: 'a' })).resolves.toMatchObject({ ok: false, error: { code: 'GAME_NOT_FOUND' } });
    await wallet.escrowGame({ gameId: 'g', roomId: 'r', userIds: ['a', 'b'], buyIn: 200 });
    expect(await wallet.settleGame({ gameId: 'g', winnerUserId: 'outside' })).toMatchObject({ ok: false, error: { code: 'WINNER_NOT_IN_GAME' } });
    const first = await wallet.settleGame({ gameId: 'g', winnerUserId: 'a' });
    expect(first).toMatchObject({ ok: true, pot: 400, winnerBalance: 1_200, roomPoints: 3 });
    expect(await wallet.settleGame({ gameId: 'g', winnerUserId: 'a' })).toEqual(first);
    expect(await wallet.settleGame({ gameId: 'g', winnerUserId: 'b' })).toMatchObject({ ok: false, error: { code: 'CONFLICT' } });
    expect(await wallet.getRoomPoints('r')).toEqual({ a: 3 });
  });

  it('preserves escrow idempotency and ledger-to-balance conservation', async () => {
    const wallet = await setup();
    await wallet.grant({ userId: 'a', amount: 250, idempotencyKey: 'ledger-grant-a' });
    const escrow = await wallet.escrowGame({ gameId: 'ledger-game', roomId: 'ledger-room', userIds: ['a', 'b'], buyIn: 200 });
    expect(escrow.ok).toBe(true);
    expect(await wallet.settleGame({ gameId: 'ledger-game', winnerUserId: 'b' })).toMatchObject({ ok: true });
    expect(await wallet.escrowGame({ gameId: 'ledger-game', roomId: 'ledger-room', userIds: ['b', 'a'], buyIn: 200 })).toEqual(escrow);
    const ledger = await current!.readLedger();
    for (const userId of ['a', 'b']) {
      const net = ledger.filter((entry) => entry.userId === userId).reduce((sum, entry) => sum + entry.amount, 0);
      expect(net).toBe(await wallet.getBalance(userId));
    }
    const gameEntries = ledger.filter((entry) => entry.gameId === 'ledger-game');
    expect(gameEntries.filter((entry) => entry.type === 'BUY_IN').reduce((sum, entry) => sum + entry.amount, 0)).toBe(-400);
    expect(gameEntries.filter((entry) => entry.type === 'PAYOUT').reduce((sum, entry) => sum + entry.amount, 0)).toBe(400);
  });

  it('serializes competing escrows without overspending or deadlocking opposite user orders', async () => {
    const wallet = await setup();
    await wallet.grant({ userId: 'one', amount: 1_000, idempotencyKey: 'one-funds' });
    const attempts = await Promise.all(Array.from({ length: 50 }, (_, index) => wallet.escrowGame({ gameId: `race-${index}`, roomId: 'race', userIds: ['one', `p${index}`], buyIn: 200 })));
    expect(attempts.filter((result) => result.ok)).toHaveLength(10);
    expect(await wallet.getBalance('one')).toBe(0);
    const overlap = await Promise.all([
      wallet.escrowGame({ gameId: 'left', roomId: 'x', userIds: ['left1', 'shared'], buyIn: 200 }),
      wallet.escrowGame({ gameId: 'right', roomId: 'x', userIds: ['shared', 'left1'], buyIn: 200 }),
    ]);
    expect(overlap.every((result) => result.ok)).toBe(true);
  });

  it('refunds each escrowed buy-in once and excludes refunded games from recovery listings', async () => {
    const wallet = await setup();
    await wallet.escrowGame({ gameId: 'refund', roomId: 'r', userIds: ['a', 'b'], buyIn: 200 });
    expect(await wallet.listEscrowedGames()).toHaveLength(1);
    expect(await wallet.refundGame('refund')).toEqual({ ok: true, refunded: true });
    expect(await wallet.refundGame('refund')).toEqual({ ok: true, refunded: false });
    expect(await wallet.getBalance('a')).toBe(1_000);
    expect(await wallet.listEscrowedGames()).toHaveLength(0);
    expect(await wallet.settleGame({ gameId: 'refund', winnerUserId: 'a' })).toMatchObject({ ok: false, error: { code: 'CONFLICT' } });
  });
});

it('exports a typed operation error for callers that need invalid grant details', () => {
  expect(new WalletOperationError('INVALID_AMOUNT').code).toBe('INVALID_AMOUNT');
});
