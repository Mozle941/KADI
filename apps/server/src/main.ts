import { pathToFileURL, fileURLToPath } from 'node:url';
import { Pool } from 'pg';
import { Redis } from 'ioredis';
import { createJwtVerifier } from './auth.js';
import { parseConfig, runMigrations } from './config.js';
import { createHttpApp } from './http.js';
import { RedisRoomStore } from './redis-store.js';
import { createServer, type StreetServer } from './server.js';
import { PostgresUserStore } from './users.js';
import { PostgresWallet } from './wallet/wallet.js';

export async function startServer(env: NodeJS.ProcessEnv = process.env): Promise<() => Promise<void>> {
  const config = parseConfig(env);
  const pool = new Pool({ connectionString: config.databaseUrl });
  const redis = new Redis(config.redisUrl);
  let street: StreetServer | null = null;
  let closed = false;
  try {
    await redis.ping();
    await runMigrations(pool, fileURLToPath(new URL('../migrations/', import.meta.url)));
    const userStore = new PostgresUserStore(pool);
    const wallet = new PostgresWallet(pool);
    const auth = createJwtVerifier({ jwksUrl: config.jwksUrl, issuer: config.jwtIssuer, audience: config.jwtAudience });
    const http = createHttpApp({
      auth,
      userStore,
      wallet,
      allowedOrigins: config.allowedOrigins,
      readiness: {
        postgres: async () => pool.query('SELECT 1'),
        redis: async () => redis.ping(),
      },
    });
    await http.ready();
    street = createServer({
      auth,
      store: new RedisRoomStore(redis),
      wallet,
      userStore,
      httpServer: http.server,
      allowedOrigins: config.allowedOrigins,
    });
    await street.retryPendingSettlements();
    await street.recoverRooms();
    await street.listen(config.port, '0.0.0.0');
    return async () => {
      if (closed) return;
      closed = true;
      await street?.close();
      await redis.quit();
      await pool.end();
    };
  } catch (error) {
    if (street) await street.close().catch(() => undefined);
    redis.disconnect();
    await pool.end().catch(() => undefined);
    throw error;
  }
}

async function main(): Promise<void> {
  const shutdown = await startServer();
  let stopping = false;
  process.once('SIGTERM', () => {
    if (stopping) return;
    stopping = true;
    void shutdown().then(() => process.exit(0)).catch(() => process.exit(1));
  });
  process.once('SIGINT', () => {
    if (stopping) return;
    stopping = true;
    void shutdown().then(() => process.exit(0)).catch(() => process.exit(1));
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  void main().catch((error: unknown) => {
    const message = error instanceof Error ? error.message : 'Startup failed';
    console.error(message);
    process.exitCode = 1;
  });
}
