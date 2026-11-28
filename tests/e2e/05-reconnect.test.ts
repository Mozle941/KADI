import { expect, it } from 'vitest';
import { setupE2E, assertGameFinished, connectBot, type GameStatePayload } from './support.js';
import { roomWithBots, startGame, eventually, balanceSnapshot } from './scenarios.js';
it('05: reconnect receives resumed game state and keeps its hand', async () => {
  const c = await setupE2E();
  try {
    const { sockets, users } = await roomWithBots(c, 2);
    const beforeBalances = await balanceSnapshot(c, users);
    await startGame(c, sockets);
    const before = await c.record(users[0]!);
    const hand = before.game!.players.find((player) => player.id === users[0])!.hand.map((card) => card.id).sort();
    sockets[0]!.disconnect();
    const replacement = await connectBot(c, users[0]!);
    const statePromise = new Promise<GameStatePayload>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`seed=${c.seed} resume state timed out`)), 2_000);
      replacement.once('game:state', (payload) => { clearTimeout(timer); resolve(payload); });
    });
    replacement.emit('game:sync', () => undefined);
    const state = await statePromise;
    expect(state.players.find((player) => player.seat === before.game!.players.find((player) => player.id === users[0])!.seat)!.hand.map((card) => card.id).sort(), `seed=${c.seed}`).toEqual(hand);
    await eventually(() => c.record(users[0]!), (record) => record.members.find((member) => member.userId === users[0])?.connected === true);
    await c.runBots(await c.record(users[0]!));
    const finished = await c.record(users[0]!);
    await assertGameFinished(c, finished, beforeBalances, users);
    for (const userId of users) expect(c.gameOverCounts.get(userId), `seed=${c.seed} one game-over ${userId}`).toBe(1);
  } catch (error) { console.error(`seed=${c.seed} scenario=5`); throw error; }
});
