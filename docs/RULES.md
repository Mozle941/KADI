# Street — Game Rules

## Game setup

Street uses a standard 52-card deck plus a red and a black Joker (54 cards total). The game supports 2–7 players. Deal 3–5 cards to each player, then reveal a starting card by drawing until a 4, 5, 6, or 7 is found; return skipped cards to the draw pile and reshuffle it. The caller supplies the starter seat and random-number generator. Play begins in ascending seat order, with direction `+1`; the initial requirement is `MATCH_TOP`.

The engine stores a 15-second turn deadline. `drawCap` is at most 10 and must be greater than `cardsPerPlayer`. Cards are never duplicated or created: each card is in exactly one player's hand, the draw pile, or the discard pile.

## Cards and effects

| Cards | Effect |
|---|---|
| 4, 5, 6, 7, 9, 10 | Normal cards; 4–7 can also answer a Question. |
| 2, 3 | Add 2 or 3 to a pending draw penalty. |
| Joker | Adds 5 to a pending draw penalty and sets a colour requirement matching the Joker. |
| Q, 8 | Starts a same-suit answer obligation; the same player must answer during the same turn. |
| K | Reverses direction. |
| J | Skips the next active player unless a draw penalty is pending. |
| Ace (not of Spades) | Cancels a pending draw penalty and sets a suit requirement; otherwise requests a suit. Against a REQUEST, may cancel one requested half. |
| Ace of Spades (Congress) | Cancels a pending draw penalty and requests one exact Normal card (4–7, 9, or 10) currently in the requester's hand. |

With no pending obligation, a card must match the top discard by suit or rank, except Jokers and Aces, which are wild. `SUIT` and `COLOR` requirements accept a matching card, Joker, or Ace. A `REQUEST` accepts a card matching every requested non-null part. Playing the exact requested card clears the request before applying that card's own effect.

A pending DRAW can be answered by a 2, 3, Joker, K, J, or Ace, regardless of suit; draw penalties stack. A non-spades Ace cancels the accumulated penalty and sets its printed suit as the requirement. A pending ANSWER accepts a 4–7 of the requested suit, or a Q/8 matching the top card by suit or rank. The same player remains in turn while an ANSWER is pending.

A PLAY is an ordered multi-drop. Each item is checked against the state produced by earlier items; an invalid item rejects the whole action without changing state. After the last item, a remaining ANSWER keeps the turn with the same player. Otherwise the turn advances through active players in the current direction, including any skips. A K can reverse direction before a pending penalty reaches its next player.

## Confirmed edge-case resolutions

1. **Joker or Ace during a pending ANSWER:** Reject every such play with `UNSPECIFIED_RULE`; do not change state. This applies to any item in a multi-drop.
2. **Ace of Spades during a REQUEST:** Ace of Spades may be played regardless of the requested suit or rank. Its special effect applies: it replaces the prior request with an exact suit/rank matching a Normal card (4–7, 9, or 10) still held by the requester after playing the Ace. Power cards and cards not in the requester's hand cannot be requested. The Ace is not playable if no Normal request card remains in hand.
3. **Play-item parameters:** Reject irrelevant or conflicting parameters with `ILLEGAL_PLAY`; report a missing required parameter as `MISSING_PARAM`. `chosenSuit` is required only for a non-spades Ace played without a pending DRAW or active REQUEST. Against a REQUEST, a non-spades Ace requires `cancelPart` naming a currently non-null requested half; it clears only that half, and when no request half remains, the Ace's printed suit becomes the requirement. A non-spades Ace cancelling a DRAW uses its printed suit and takes no `chosenSuit`. Ace of Spades requires `request` with a valid suit and the exact suit/rank of a held Normal card; other ranks are rejected. Other cards accept no Ace parameters.
4. **Draw pile shortfall:** If the draw pile cannot supply a full pending DRAW penalty, shuffle all discard cards except the top played card into the draw pile, then draw the full requested amount when possible. Never draw only a partial amount. If even the recycled pile cannot satisfy the full penalty, eliminate the player without drawing a partial amount; place their hand beneath the top discard, clear the penalty, and advance to the next active seat. Include an `ELIMINATED` event with reason `INSUFFICIENT_PENALTY`. A short ordinary one-card draw that cannot be supplied still returns `UNSPECIFIED_RULE` unchanged.
10. **Bot without a penalty counter:** When a bot is next to act under a pending DRAW and has no legal counter-card, it must not remain stuck or attempt a draw. It submits `FORFEIT_PENALTY`; the engine validates that no counter is legal, eliminates that seat, places its hand beneath the top discard, clears the penalty, and advances play. If a legal counter exists, the bot must play a counter rather than voluntarily drawing.
5. **Elimination/removal discard order:** Keep the current top played card on top. Place the departing player's hand immediately beneath it in its existing hand order, above the older discard cards.
6. **No active players after a draw/removal:** If exactly one ACTIVE player remains, that player wins. If none remain, the game finishes as a void game with no winner; no room points or payout are awarded and all buy-ins are refunded.
7. **Malformed inputs and RNG:** A malformed action or invalid external game state returns `UNSPECIFIED_RULE` without changing state. The injected random-number generator must return a finite number in `[0, 1)`; invalid output raises `RangeError` rather than silently substituting a value.
8. **Host departure from a LOBBY or FINISHED room:** The earliest-joined remaining member becomes host. If no members remain, delete the room and release its code. Leaving during PLAYING remains disallowed.
9. **Reshuffle RNG:** `applyAction` requires an injected RNG; there is no deterministic default. Callers must supply the generator even for actions that do not happen to reshuffle.

## Drawing, elimination, and timeouts

With a pending DRAW, draw the full accumulated penalty; if recycling still leaves too few cards, eliminate the player as specified above. A bot with no legal counter is eliminated through `FORFEIT_PENALTY`; a bot with a legal counter must play it. With pending ANSWER, draw one card instead of answering. With no pending obligation, a player may draw one card on their turn even when a legal play is available. In all cases, drawing passes the turn; a drawn card cannot be played during that same turn. If the draw pile is short, use the discard reshuffle rule above. After drawing, a hand exceeding `drawCap` is eliminated. Before a human-initiated draw that would exceed the cap, the client must explain the resulting elimination and let the player cancel or explicitly confirm the draw. The host chooses the room's draw cap before starting; it must exceed the number of cards dealt and is displayed in the lobby. Removed and eliminated hands are placed beneath the top discard as specified above, and those seats are skipped thereafter.

A timeout before the deadline is rejected. A due timeout performs the applicable draw and increments the player's timeout count; the third timeout removes the player. After any draw or removal, evaluate whether the game has one or zero ACTIVE players.

## Niko Kadi and finishing

The Kadi call window lasts from the end of the caller's turn until the next player's first accepted action. A call outside that window is rejected. A false call has no penalty. A player may empty their hand and win only if Kadi was called and every card in that PLAY is Normal; otherwise reject the play with `FINISH_NOT_ALLOWED` and leave state unchanged. A winner receives the whole pot once and earns 3 points in that room.

## Economy and room behavior

Coins are virtual whole-number balances. New users receive 1,000 coins on first use. The host sets the buy-in, from 200 through 10,000 coins per player. At game start, debit every player's buy-in atomically; insufficient funds block the start without changing the room or debiting any player. Eliminated or removed players' buy-ins remain in the pot. The winner receives the entire pot; rematches require fresh buy-ins. Room points are isolated to their room. Never expose another user's balance.

An escrowed game that is still unsettled when the server restarts is refunded in full. Settlements are idempotent and pending winner payouts are retried. A void game follows the same idempotent refund principle and awards no points.

## Randomness and engine API

Game creation and every action receive an injected RNG. The engine is deterministic for the same state, action, time, and RNG sequence. Rule violations return errors rather than mutating input state or throwing; malformed states/actions return `UNSPECIFIED_RULE`. Invalid RNG output is a caller/configuration error and raises `RangeError`.
