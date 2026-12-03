import { expect } from 'vitest';
import { randomUUID } from 'node:crypto';
import type { E2EContext, TestSocket } from './support.js';
import { connectBot } from './support.js';

let roomSequence = 0;
export async function roomWithBots(context: E2EContext, count: number): Promise<{ sockets: TestSocket[]; users: string[]; code: string }> {
  const sequence = ++roomSequence;
  const run = randomUUID().slice(0, 8);
  const users = Array.from({ length: count }, (_, index) => `seed-${context.seed}-${run}-r${sequence}-p${index + 1}`);
  const sockets: TestSocket[] = [];
  for (const user of users) sockets.push(await connectBot(context, user));
  const code = await context.createRoom(sockets[0]!, count);
  for (const socket of sockets.slice(1)) expect((await context.join(socket, code)).ok, `seed=${context.seed} join`).toBe(true);
  return { sockets, users, code };
}
export async function startGame(context: E2EContext, sockets: TestSocket[]): Promise<void> {
  const result = await context.start(sockets[0]!);
  expect(result, `seed=${context.seed} start result=${JSON.stringify(result)}`).toMatchObject({ ok: true });
}
export async function balanceSnapshot(context: E2EContext, users: string[]): Promise<Record<string, number>> {
  return Object.fromEntries(await Promise.all(users.map(async (id) => [id, await context.wallet.getBalance(id)] as const)));
}
export async function eventually<T>(read: () => Promise<T>, accept: (value: T) => boolean, attempts = 100): Promise<T> {
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    const value = await read();
    if (accept(value)) return value;
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  throw new Error('Timed out waiting for e2e state transition');
}
