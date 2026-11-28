import { expect, it } from 'vitest';
import { setupE2E, assertGameFinished, gameOverCounter } from './support.js';
import { roomWithBots, startGame, balanceSnapshot } from './scenarios.js';
it('02: seven-player full game settles the seven buy-ins once', async () => {
  const c = await setupE2E();
  try {
    const { sockets, users } = await roomWithBots(c, 7);
    const before = await balanceSnapshot(c, users);
    const notices = sockets.map((socket) => gameOverCounter(c, socket));
    await startGame(c, sockets);
    await c.runBots(await c.record(users[0]!));
    await assertGameFinished(c, await c.record(users[0]!), before, users);
    expect((await c.record(users[0]!)).pot, `seed=${c.seed}`).toBe(1_400);
    expect(notices.map((item) => item.count()), `seed=${c.seed}`).toEqual(Array(7).fill(1));
  } catch (error) { console.error(`seed=${c.seed} scenario=2`); throw error; }
});
