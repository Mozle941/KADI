import type { Card } from '@street/engine';

export function toggleSelection(selection: Card[], card: Card, legalCardIds: string[]): Card[] {
  const selectedIndex = selection.findIndex((selected) => selected.id === card.id);
  if (selectedIndex >= 0) return selection.filter((selected) => selected.id !== card.id);

  if (selection.length === 0) return legalCardIds.includes(card.id) ? [card] : selection;
  if (card.rank === 'A') return legalCardIds.includes(card.id) ? [card] : selection;
  return [...selection, card];
}

export function clearSelection(): Card[] {
  return [];
}
