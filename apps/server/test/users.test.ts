import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Pool } from 'pg';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { InMemoryUserStore, PostgresUserStore } from '../src/users.js';
import { runMigrations } from '../src/config.js';
import type { UserStore } from '../src/types.js';

const testDatabaseUrl = process.env.TEST_DATABASE_URL;
const pool = testDatabaseUrl ? new Pool({ connectionString: testDatabaseUrl }) : null;
const stores: Array<{ name: string; create: () => UserStore }> = [{ name: 'in-memory', create: () => new InMemoryUserStore() }];
if (pool) stores.push({ name: 'postgres', create: () => new PostgresUserStore(pool!) });
const profileId = `profile-contract-${process.pid}`;

beforeAll(async () => {
  if (pool) {
    const sql = await readFile(fileURLToPath(new URL('../migrations/002_users.sql', import.meta.url)), 'utf8');
    await pool.query(sql);
  }
});
afterAll(async () => {
  if (pool) {
    await pool.query('DELETE FROM users WHERE user_id LIKE $1', [`${profileId}%`]);
    await pool.end();
  }
});

if (!pool) describe('Postgres UserStore contract (not run: TEST_DATABASE_URL is unset)', () => {
  it.skip('uses the shared profile-store contract against PostgreSQL', () => undefined);
});

describe.each(stores)('$name UserStore contract', ({ create }) => {
  it('returns null for a missing profile and upserts then updates a display name', async () => {
    const store = create();
    const id = `${profileId}-${Math.random().toString(36).slice(2)}`;
    expect(await store.get(id)).toBeNull();
    expect(await store.upsertDisplayName(id, 'Amina')).toEqual({ userId: id, displayName: 'Amina' });
    expect(await store.get(id)).toEqual({ userId: id, displayName: 'Amina' });
    expect(await store.upsertDisplayName(id, 'Amina K')).toEqual({ userId: id, displayName: 'Amina K' });
    expect(await store.get(id)).toEqual({ userId: id, displayName: 'Amina K' });
    if (pool && store instanceof PostgresUserStore) await pool.query('DELETE FROM users WHERE user_id = $1', [id]);
  });
});
