import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import type { Pool } from 'pg';

const envSchema = z.object({
  PORT: z.string().optional().default('3000').transform((value) => Number(value)).pipe(z.number().int().min(1).max(65_535)),
  DATABASE_URL: z.string().trim().min(1),
  REDIS_URL: z.string().trim().min(1),
  JWT_JWKS_URL: z.string().trim().url(),
  JWT_ISSUER: z.string().trim().min(1),
  JWT_AUDIENCE: z.string().trim().min(1),
  ALLOWED_ORIGINS: z.string().optional().default(''),
  NODE_ENV: z.string().optional(),
});

export type RuntimeConfig = {
  port: number;
  databaseUrl: string;
  redisUrl: string;
  jwksUrl: URL;
  jwtIssuer: string;
  jwtAudience: string;
  allowedOrigins: string[];
};

export function parseConfig(env: NodeJS.ProcessEnv): RuntimeConfig {
  const parsed = envSchema.safeParse(env);
  if (!parsed.success) {
    const variables = [...new Set(parsed.error.issues.map((issue) => String(issue.path[0] ?? 'environment')))].join(', ');
    throw new Error(`Invalid configuration: ${variables}`);
  }
  const value = parsed.data;
  const jwksUrl = new URL(value.JWT_JWKS_URL);
  if (jwksUrl.protocol !== 'https:' && !(jwksUrl.protocol === 'http:' && value.NODE_ENV === 'test')) {
    throw new Error('Invalid configuration: JWT_JWKS_URL must use HTTPS (HTTP is allowed only in test)');
  }
  const allowedOrigins = value.ALLOWED_ORIGINS.split(',').map((origin) => origin.trim()).filter(Boolean);
  for (const origin of allowedOrigins) {
    try {
      const parsedOrigin = new URL(origin);
      if (parsedOrigin.origin !== origin || !['http:', 'https:'].includes(parsedOrigin.protocol)) throw new Error();
    } catch {
      throw new Error('Invalid configuration: ALLOWED_ORIGINS');
    }
  }
  return {
    port: value.PORT,
    databaseUrl: value.DATABASE_URL,
    redisUrl: value.REDIS_URL,
    jwksUrl,
    jwtIssuer: value.JWT_ISSUER,
    jwtAudience: value.JWT_AUDIENCE,
    allowedOrigins,
  };
}

export async function runMigrations(pool: Pool, migrationsDirectory: string): Promise<string[]> {
  const filenames = (await readdir(migrationsDirectory)).filter((name) => /^\d+_[\w-]+\.sql$/.test(name)).sort((a, b) => a.localeCompare(b));
  const client = await pool.connect();
  const applied: string[] = [];
  let lockAcquired = false;
  try {
    // Serialize even the first creation of schema_migrations. Locking only
    // inside the per-migration transactions still lets first-start callers
    // race while PostgreSQL creates the tracking table's catalog type.
    await client.query('SELECT pg_advisory_lock(hashtext($1))', ['street-engine-migrations']);
    lockAcquired = true;
    await client.query('CREATE TABLE IF NOT EXISTS schema_migrations (filename TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW())');
    for (const filename of filenames) {
      const sql = await readFile(join(migrationsDirectory, filename), 'utf8');
      await client.query('BEGIN');
      try {
        const existing = await client.query<{ filename: string }>('SELECT filename FROM schema_migrations WHERE filename = $1', [filename]);
        if (existing.rows.length === 0) {
          await client.query(sql);
          await client.query('INSERT INTO schema_migrations (filename) VALUES ($1)', [filename]);
          applied.push(filename);
        }
        await client.query('COMMIT');
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      }
    }
  } finally {
    try {
      if (lockAcquired) await client.query('SELECT pg_advisory_unlock(hashtext($1))', ['street-engine-migrations']);
    } finally {
      client.release();
    }
  }
  return applied;
}
