import { expect, it } from 'vitest';
import { io as connect } from 'socket.io-client';
import { setupE2E } from './support.js';
import { roomWithBots } from './scenarios.js';
it('10: rejects invalid auth and malformed or oversized payload abuse', async () => {
  const c = await setupE2E();
  try {
    const missing = connect(c.endpoint, { auth: {}, reconnection: false, transports: ['websocket'] });
    await expect(new Promise<void>((resolve, reject) => { missing.once('connect', resolve); missing.once('connect_error', reject); })).rejects.toMatchObject({ message: 'UNAUTHENTICATED' });
    const expired = await c.tokens('expired', { exp: Math.floor(Date.now() / 1000) - 30 });
    const badAudience = await c.tokens('wrong-audience', { aud: 'not-street' });
    for (const token of [expired, badAudience]) {
      const socket = connect(c.endpoint, { auth: { token }, reconnection: false, transports: ['websocket'] });
      await expect(new Promise<void>((resolve, reject) => { socket.once('connect', resolve); socket.once('connect_error', reject); })).rejects.toMatchObject({ message: 'UNAUTHENTICATED' });
      socket.disconnect();
    }
    const { sockets, code, users } = await roomWithBots(c, 2);
    const unknown = await c.ack(sockets[0]!, (cb) => sockets[0]!.emit('room:join', { code, extra: true }, cb));
    expect(unknown).toMatchObject({ ok: false, error: { code: 'INVALID_PAYLOAD' } });
    const outsider = await c.client(`outsider-${c.seed}`);
    for (let attempt = 0; attempt < 11; attempt += 1) {
      const result = await c.ack(outsider, (cb) => outsider.emit('room:join', { code: 'ZZZZZZ' }, cb));
      if (attempt === 10) expect(result).toMatchObject({ ok: false, error: { code: 'RATE_LIMITED' } });
    }
    const oversizedSocket = await c.client(`oversized-${c.seed}`);
    const disconnected = new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`seed=${c.seed} oversized frame did not disconnect`)), 2_000);
      oversizedSocket.once('disconnect', () => { clearTimeout(timer); resolve(); });
    });
    oversizedSocket.emit('room:create', { excess: 'x'.repeat(11 * 1024) }, () => undefined);
    await disconnected;
    expect([...users, `outsider-${c.seed}`, `oversized-${c.seed}`].map((id) => c.gameOverCounts.get(id) ?? 0), `seed=${c.seed} no game-over`).toEqual([0, 0, 0, 0]);
  } catch (error) { console.error(`seed=${c.seed} scenario=10`); throw error; }
});
