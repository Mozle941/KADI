import { z } from 'zod';

const suit = z.enum(['H', 'D', 'S', 'C']);
const rank = z.enum(['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'JOKER']);
export const createPayload = z.object({ maxPlayers: z.number().int().min(2).max(7), cardsPerPlayer: z.number().int().min(3).max(5), drawCap: z.number().int().min(1).max(10), buyIn: z.number().safe().int().min(200).max(10_000) }).strict();
export const codePayload = z.object({ code: z.string().regex(/^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$/) }).strict();
const playItem = z.object({ cardId: z.string().min(1).max(16), chosenSuit: suit.optional(), request: z.object({ suit, rank: rank.refine((value) => value !== 'JOKER') }).strict().optional(), cancelPart: z.enum(['SUIT', 'RANK']).optional() }).strict();
export const playPayload = z.object({ items: z.array(playItem).min(1).max(54) }).strict();
export const noPayload = z.undefined();
