import { expect, it } from 'vitest';
import { setupE2E, assertGameFinished } from './support.js';
import { eventually, roomWithBots, startGame } from './scenarios.js';
it('03: completes 200 deterministic games for 2–7 players within 2000 actions', async () => {
  const c = await setupE2E();
  try {
    for (let gameIndex = 0; gameIndex < 200; gameIndex += 1) {
      const count = 2 + gameIndex % 6;
      const gameSeed = c.seed + gameIndex;
      const { sockets, users } = await roomWithBots(c, count);
      const before = Object.fromEntries(await Promise.all(users.map(async (id) => [id, await c.wallet.getBalance(id)] as const)));
      const gameOverBefore = new Map(users.map((id) => [id, c.gameOverCounts.get(id) ?? 0]));
      await startGame(c, sockets);
      await c.runBots(await c.record(users[0]!), 2_000);
      const record = await c.record(users[0]!);
      expect(record.game?.phase, `seed=${gameSeed} game=${gameIndex}`).toBe('FINISHED');
      expect(record.pot, `seed=${gameSeed} game=${gameIndex}`).toBe(200 * count);
      await assertGameFinished(c, record, before, users);
      await eventually(() => Promise.resolve(users.map((user) => c.gameOverCounts.get(user) ?? 0)), (counts) => counts.every((count, index) => count === (gameOverBefore.get(users[index]!) ?? 0) + 1));
      for (const user of users) expect(c.gameOverCounts.get(user), `seed=${gameSeed} game=${gameIndex} game-over ${user}`).toBe((gameOverBefore.get(user) ?? 0) + 1);
    }
    console.info(`UNSPECIFIED_RULE x ${c.unspecifiedRules} seed=${c.seed}`);
  } catch (error) { console.error(`seed=${c.seed} scenario=3`); throw error; }
}, 120_000);
