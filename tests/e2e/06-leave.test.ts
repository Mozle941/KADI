import { expect, it } from 'vitest';
import { setupE2E, assertGameFinished, gameOverCounter } from './support.js';
import { roomWithBots, startGame, balanceSnapshot } from './scenarios.js';
it('06: room:leave removes the seat but leaves its buy-in in the pot', async () => {
  const c = await setupE2E();
  try {
    const { sockets, users } = await roomWithBots(c, 3);
    const before = await balanceSnapshot(c, users);
    const counters = sockets.map((socket) => gameOverCounter(c, socket));
    await startGame(c, sockets);
    const result = await c.ack(sockets[1]!, (cb) => sockets[1]!.emit('room:leave', cb));
    expect(result, `seed=${c.seed}`).toMatchObject({ ok: true });
    const record = await c.record(users[0]!);
    expect(record.game!.players.find((player) => player.id === users[1])?.status).toBe('REMOVED');
    expect(await c.wallet.getBalance(users[1]!)).toBe(800);
    await c.runBots(record);
    const finished = await c.record(users[0]!);
    expect(finished.pot, `seed=${c.seed}`).toBe(600);
    expect(finished.settlement).toBe('DONE');
    expect(counters.map((counter) => counter.count()), `seed=${c.seed}`).toEqual([1, 0, 1]);
    await assertGameFinished(c, finished, before, users);
  } catch (error) { console.error(`seed=${c.seed} scenario=6`); throw error; }
});
