import { Pool } from 'pg';
import { PostgresWallet } from '../src/wallet/wallet.js';

async function main(): Promise<void> {
  const [, , userId, amountText, idempotencyKey] = process.argv;
  const databaseUrl = process.env.DATABASE_URL;
  const amount = Number(amountText);
  if (!databaseUrl) throw new Error('DATABASE_URL is required');
  if (!userId || !idempotencyKey || !Number.isSafeInteger(amount) || amount <= 0) {
    throw new Error('Usage: grant <userId> <amount> <idempotencyKey>');
  }
  const pool = new Pool({ connectionString: databaseUrl });
  try {
    const result = await new PostgresWallet(pool).grant({ userId, amount, idempotencyKey });
    console.log(result.balance);
  } finally {
    await pool.end();
  }
}

void main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'Grant failed');
  process.exitCode = 1;
});
