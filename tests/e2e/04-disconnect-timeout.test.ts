import { expect, it } from 'vitest';
import { setupE2E, assertGameFinished, gameOverCounter, aceParameters } from './support.js';
import type { AckResult } from '../../apps/server/src/types.js';
import { roomWithBots, startGame, eventually, balanceSnapshot } from './scenarios.js';
it('04: disconnected bot times out three times, is removed, and settlement is once', async () => {
  const c = await setupE2E();
  try {
    const { sockets, users } = await roomWithBots(c, 3);
    const before = await balanceSnapshot(c, users);
    const counters = sockets.map((socket) => gameOverCounter(c, socket));
    await startGame(c, sockets);
    sockets[1]!.disconnect();
    for (let turn = 0; turn < 2_000; turn += 1) {
      const room = await c.record(users[0]!);
      if (room.phase === 'FINISHED') break;
      const current = room.game!.players[room.game!.current]!;
      if (current.id === users[1]) {
        c.advance(Math.max(0, room.game!.deadline - c.now()));
        c.scheduler.fire();
        await new Promise((resolve) => setTimeout(resolve, 0));
      } else {
        const socket = sockets.find((candidate) => (candidate as typeof candidate & { e2eUserId?: string }).e2eUserId === current.id)!;
        const view = await new Promise<import('./support.js').GameStatePayload>((resolve, reject) => {
          const timer = setTimeout(() => reject(new Error('bot state timeout')), 1_000);
          socket.once('game:state', (payload) => { clearTimeout(timer); resolve(payload); });
          socket.emit('game:sync', () => undefined);
        });
        let result: AckResult | undefined;
        if (view.legalCardIds.length === 0) result = await c.ack(socket, (cb) => socket.emit('game:draw', cb));
        else {
          const hand = view.players.find((player) => player.seat === view.current)!.hand;
          const candidates = [...view.legalCardIds];
          while (candidates.length > 0 && !result?.ok) {
            const cardId = candidates.splice(Math.floor(c.rng() * candidates.length), 1)[0]!;
            const card = hand.find((item) => item.id === cardId);
            const params = card ? aceParameters(card, view, c.rng) : null;
            if (!card || params === null) continue;
            result = await c.ack(socket, (cb) => socket.emit('game:play', { items: [{ cardId: card.id, ...params }] }, cb));
            if (!result.ok && result.error.code === 'UNSPECIFIED_RULE') {
              c.unspecifiedRules += 1;
              result = undefined;
            } else if (!result.ok && result.error.code !== 'FINISH_NOT_ALLOWED') {
              result = undefined;
            }
          }
        }
        if (result?.ok) {
          const latest = await c.record(current.id);
          if (latest.game?.kadiWindow?.callerSeat === current.seat) {
            const kadi = await c.ack(socket, (cb) => socket.emit('game:kadi', cb));
            if (!kadi.ok && kadi.error.code === 'UNSPECIFIED_RULE') c.unspecifiedRules += 1;
          }
        }
        if (!result?.ok) {
          const latest = await c.record(users[0]!);
          c.advance(Math.max(0, latest.game!.deadline - c.now()));
          const timer = [...c.scheduler.tasks.values()].filter((task) => !task.cleared).at(-1);
          if (timer) c.scheduler.fire(timer.id);
        }
      }
    }
    const final = await eventually(() => c.record(users[0]!), (room) => room.phase === 'FINISHED');
    expect(final.game!.players.find((player) => player.id === users[1])?.status, `seed=${c.seed}`).toBe('REMOVED');
    expect(final.game!.players.find((player) => player.id === users[1])?.timeouts, `seed=${c.seed}`).toBe(3);
    await eventually(() => Promise.resolve(counters.map((counter) => counter.count())), (counts) => counts[0] === 1 && counts[2] === 1);
    expect(counters.map((counter) => counter.count()), `seed=${c.seed}`).toEqual([1, 0, 1]);
    expect(final.settlement).toBe('DONE');
    await assertGameFinished(c, final, before, users);
  } catch (error) { console.error(`seed=${c.seed} scenario=4`); throw error; }
});
