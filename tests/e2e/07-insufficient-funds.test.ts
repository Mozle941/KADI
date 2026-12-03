import { expect, it } from 'vitest';
import { setupE2E } from './support.js';
import { roomWithBots } from './scenarios.js';
it('07: one underfunded user receives INSUFFICIENT_FUNDS and balances do not change', async () => {
  const c = await setupE2E({ initialBalance: 0 });
  try {
    const { sockets, users } = await roomWithBots(c, 2);
    await c.wallet.grant({ userId: users[0]!, amount: 1_000, idempotencyKey: `fund-${users[0]}` });
    const before = await Promise.all(users.map((id) => c.wallet.getBalance(id)));
    const result = await c.start(sockets[0]!);
    expect(result, `seed=${c.seed}`).toMatchObject({ ok: false, error: { code: 'INSUFFICIENT_FUNDS', userIds: [users[1]] } });
    expect(await Promise.all(users.map((id) => c.wallet.getBalance(id))), `seed=${c.seed}`).toEqual(before);
    expect((await c.record(users[0]!)).phase).toBe('LOBBY');
    expect(users.map((id) => c.gameOverCounts.get(id) ?? 0), `seed=${c.seed} no game-over without a started game`).toEqual([0, 0]);
  } catch (error) { console.error(`seed=${c.seed} scenario=7`); throw error; }
});
