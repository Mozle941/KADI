import type { Pending, Requirement, Suit } from '@street/engine';

const SUIT_NAMES: Record<Suit, string> = { H: 'hearts', D: 'diamonds', S: 'spades', C: 'clubs' };
const SUIT_SINGULAR: Record<Suit, string> = { H: 'heart', D: 'diamond', S: 'spade', C: 'club' };

function requirementLabel(requirement: Requirement): string {
  switch (requirement.kind) {
    case 'MATCH_TOP': return 'Match suit or rank of the top card';
    case 'SUIT': return `Play a ${SUIT_SINGULAR[requirement.suit]}`;
    case 'COLOR': return `Play a ${requirement.color === 'R' ? 'red' : 'black'} card`;
    case 'REQUEST': {
      if (requirement.suit && requirement.rank) return `Requested: ${requirement.rank} of ${SUIT_NAMES[requirement.suit]}`;
      if (requirement.suit) return `Requested: any ${SUIT_NAMES[requirement.suit]}`;
      if (requirement.rank) return `Requested: any ${requirement.rank}`;
      return 'Requested: any card';
    }
  }
}

function pendingLabel(pending: Pending): string | null {
  if (pending?.kind === 'DRAW') return `Penalty: draw ${pending.total} or counter`;
  if (pending?.kind === 'ANSWER') return `Answer with a 4-7 of ${SUIT_NAMES[pending.suit]} or draw 1`;
  return null;
}

export function bannerText(requirement: Requirement, pending: Pending): string[] {
  const text = [requirementLabel(requirement)];
  const pendingText = pendingLabel(pending);
  if (pendingText !== null) text.push(pendingText);
  return text;
}
