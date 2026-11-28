import { expect, it } from 'vitest';
import { setupE2E, assertGameFinished, gameOverCounter } from './support.js';
import { roomWithBots, startGame, balanceSnapshot } from './scenarios.js';
it('01: two-player full game settles once and conserves coins', async () => {
  const c = await setupE2E();
  try {
    const { sockets, users } = await roomWithBots(c, 2);
    const before = await balanceSnapshot(c, users);
    const notices = sockets.map((socket) => gameOverCounter(c, socket));
    await startGame(c, sockets);
    await c.runBots(await c.record(users[0]!));
    const record = await c.record(users[0]!);
    await assertGameFinished(c, record, before, users);
    expect(notices.map((item) => item.count()), `seed=${c.seed}`).toEqual([1, 1]);
  } catch (error) { console.error(`seed=${c.seed} scenario=1`); throw error; }
});
