import { afterAll, describe, expect, it } from 'vitest';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Pool } from 'pg';
import { parseConfig, runMigrations } from '../src/config.js';

const validEnv: NodeJS.ProcessEnv = {
  DATABASE_URL: 'postgres://localhost/street',
  REDIS_URL: 'redis://localhost:6379',
  JWT_JWKS_URL: 'https://issuer.test/jwks',
  JWT_ISSUER: 'issuer',
  JWT_AUDIENCE: 'street',
};

describe('runtime config', () => {
  it('applies defaults and parses the allowed-origin list', () => {
    expect(parseConfig({ ...validEnv, ALLOWED_ORIGINS: 'https://one.example, https://two.example' })).toMatchObject({
      port: 3000, allowedOrigins: ['https://one.example', 'https://two.example'],
    });
  });

  it.each([
    ['DATABASE_URL', { DATABASE_URL: undefined }],
    ['REDIS_URL', { REDIS_URL: undefined }],
    ['JWT_JWKS_URL', { JWT_JWKS_URL: 'not-a-url' }],
    ['JWT_ISSUER', { JWT_ISSUER: '' }],
    ['JWT_AUDIENCE', { JWT_AUDIENCE: '' }],
    ['PORT', { PORT: '3.5' }],
    ['ALLOWED_ORIGINS', { ALLOWED_ORIGINS: 'not-an-origin' }],
  ])('names %s for invalid configuration', (variable, values) => {
    expect(() => parseConfig({ ...validEnv, ...values })).toThrow(variable);
  });

  it('requires HTTPS for JWKS except in test mode', () => {
    expect(() => parseConfig({ ...validEnv, JWT_JWKS_URL: 'http://localhost/jwks' })).toThrow('JWT_JWKS_URL');
    expect(parseConfig({ ...validEnv, JWT_JWKS_URL: 'http://localhost/jwks', NODE_ENV: 'test' }).jwksUrl.protocol).toBe('http:');
  });
});

const testDatabaseUrl = process.env.TEST_DATABASE_URL;
const pool = testDatabaseUrl ? new Pool({ connectionString: testDatabaseUrl }) : null;
afterAll(async () => { if (pool) await pool.end(); });

it.skipIf(!pool)('applies numbered migrations in order and skips them on a second start (requires TEST_DATABASE_URL)', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'street-migrations-'));
  const suffix = `${process.pid}_${Date.now()}`;
  const first = `001_${suffix}_first.sql`;
  const second = `002_${suffix}_second.sql`;
  await writeFile(join(directory, first), `CREATE TABLE IF NOT EXISTS migration_order_${process.pid} (position INTEGER PRIMARY KEY); INSERT INTO migration_order_${process.pid} VALUES (1) ON CONFLICT DO NOTHING;`);
  await writeFile(join(directory, second), `INSERT INTO migration_order_${process.pid} VALUES (2) ON CONFLICT DO NOTHING;`);
  try {
    expect(await runMigrations(pool!, directory)).toEqual([first, second]);
    expect(await runMigrations(pool!, directory)).toEqual([]);
    const result = await pool!.query<{ position: number }>(`SELECT position FROM migration_order_${process.pid} ORDER BY position`);
    expect(result.rows.map((row) => row.position)).toEqual([1, 2]);
    await pool!.query(`DROP TABLE migration_order_${process.pid}`);
    await pool!.query('DELETE FROM schema_migrations WHERE filename = ANY($1)', [[first, second]]);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
