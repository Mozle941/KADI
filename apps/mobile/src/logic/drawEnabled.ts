import type { Pending } from '@street/engine';

export function drawEnabled(_pending: Pending, _legalCardIds: string[]): boolean {
  return true;
}

export function drawLabel(pending: Pending): string {
  if (pending?.kind === 'DRAW') return `Draw ${pending.total}`;
  if (pending?.kind === 'ANSWER') return 'Draw 1';
  return 'Draw 1';
}
