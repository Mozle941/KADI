import { expect, it } from 'vitest';
import { setupE2E, assertGameFinished, aceParameters } from './support.js';
import { roomWithBots, startGame, balanceSnapshot } from './scenarios.js';
it('09: simultaneous current-player actions serialize with no lost transition', async () => {
  const c = await setupE2E();
  try {
    const { sockets, users } = await roomWithBots(c, 2);
    const balances = await balanceSnapshot(c, users);
    await startGame(c, sockets);
    const before = await c.record(users[0]!);
    const actor = sockets.find((socket) => (socket as typeof socket & { e2eUserId?: string }).e2eUserId === before.game!.players[before.game!.current]!.id)!;
    const viewPromise = new Promise<import('./support.js').GameStatePayload>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('game state timeout')), 1_000);
      actor.once('game:state', (payload) => { clearTimeout(timer); resolve(payload); });
      actor.emit('game:sync', () => undefined);
    });
    const view = await viewPromise;
    const hand = view.players.find((player) => player.seat === view.current)!.hand;
    const selected = view.legalCardIds.map((cardId) => {
      const card = hand.find((candidate) => candidate.id === cardId);
      const params = card ? aceParameters(card, view, c.rng) : null;
      return card && params !== null ? { card, params } : null;
    }).find((entry) => entry !== null);
    const firstCard = selected?.card.id;
    const parameters = selected?.params;
    const emitAction = (cb: (result: import('../../apps/server/src/types.js').AckResult) => void): void => {
      if (firstCard && parameters) actor.emit('game:play', { items: [{ cardId: firstCard, ...parameters }] }, cb);
      else actor.emit('game:draw', cb);
    };
    const outcomes = await Promise.all([
      c.ack(actor, emitAction),
      c.ack(actor, emitAction),
    ]);
    expect(outcomes.filter((result) => result.ok), `seed=${c.seed}`).toHaveLength(1);
    expect(outcomes.filter((result) => !result.ok), `seed=${c.seed}`).toHaveLength(1);
    const after = await c.record(users[0]!);
    expect(after.version).toBe(before.version + 1);
    expect(after.game!.current).toBeGreaterThanOrEqual(0);
    expect(after.game!.current).toBeLessThan(after.game!.players.length);
    await c.runBots(after);
    const finished = await c.record(users[0]!);
    await assertGameFinished(c, finished, balances, users);
    for (const userId of users) expect(c.gameOverCounts.get(userId), `seed=${c.seed} one game-over ${userId}`).toBe(1);
  } catch (error) { console.error(`seed=${c.seed} scenario=9`); throw error; }
});
