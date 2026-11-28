# Open questions

No unresolved game-rule edge cases remain. The nine confirmed resolutions are summarized in `docs/RULES.md` and listed here for decision history:

1. Joker or Ace during a pending ANSWER returns `UNSPECIFIED_RULE` and leaves state unchanged.
2. Ace of Spades may be played during a REQUEST regardless of the requested suit or rank; it replaces the request with the exact suit/rank of a Normal card the requester still holds. Power cards and unheld cards cannot be requested.
3. Reject irrelevant/conflicting play parameters with `ILLEGAL_PLAY`; report missing required parameters with `MISSING_PARAM`. See `docs/RULES.md` for parameter-specific requirements.
4. When a draw pile is short, reshuffle the discard pile except for its top card and draw the full amount. If the recycled pile still cannot satisfy a pending DRAW penalty, eliminate the player without a partial draw, preserve the top discard, return the player's hand beneath it, clear the penalty, and continue play. Keep a short ordinary one-card draw as `UNSPECIFIED_RULE` with no state change.
5. Put eliminated/removed hands immediately beneath the top discard, preserving hand order.
6. One remaining ACTIVE player wins; zero remaining ACTIVE players ends in a void game with no payout or points and refunds all buy-ins.
7. Malformed actions/states return `UNSPECIFIED_RULE` unchanged. Invalid RNG output raises `RangeError`.
8. When a host leaves a LOBBY or FINISHED room, the earliest-joined remaining member becomes host; an empty room is deleted and its code released.
9. Require callers to inject RNG into `applyAction`; no deterministic fallback is used.

## Recorded economy decisions

- Initial balance: new users start with 1,000 coins. This decision supersedes the step-4 prompt's default of no automatic grants.
- Maximum buy-in: 10,000 coins per player.
- Previous server-crash decision: refund each player's buy-in for an escrowed game that has not been settled. The later server-resilience specification supersedes this for games persisted in PLAYING rooms: resume the game and retain its escrow. Orphan escrow with no persisted room game is still refunded.

## Authentication and profile task

10. The specification defines only `/health`, `/me`, and `PATCH /me`. Unmatched paths or methods return `{ error: { code: 'UNSPECIFIED_RULE', message: 'unspecified rule' } }` with HTTP 500; confirm whether this fallback should instead use a conventional 404 response.

11. Mobile game-over handling: the server can emit a void-game payload with `winnerSeat` and `winnerUserId` null and settlement `PENDING` or `REFUNDED`, while the mobile protocol specifies a winner and settlement `DONE` or `PENDING`. The client currently shows the generic error and leaves game-over state unchanged for this uncovered payload; confirm the intended UI and refund representation.


## Server resilience leave cases not specified

12. If a `LEAVE` action leaves zero ACTIVE seats, should the game finish as a void game, or should another outcome apply? The server task specifies the one-ACTIVE-seat winner case but does not define this case.
13. If the host leaves during a game and there is no remaining member eligible to become host, should the room be deleted, retained without a host, or handled another way? The task refers to existing host-transfer behavior but says to return `UNSPECIFIED_RULE` when there is no successor.

## Resolved offline bot rule/engine interaction

14. Earlier owner decision: follow the engine's strictest rules. If the bot cannot legally finish (a sole non-Normal card, or a Normal singleton without an observed successful Kadi call) and the engine rejects DRAW because a card is listed as legal, the bot takes no action and returns `STUCK` with `NO_ENGINE_VALID_ACTION`. Its bot-finish limitation remains. The later penalty-counter decision below supersedes prior bot behavior only for pending DRAW turns.
15. Latest owner decision: when a bot faces a pending DRAW and has no legal counter-card, eliminate that bot and continue the game with the remaining active seats; do not award the human an automatic win. The bot must play a legal counter when one exists. The engine enforces this through `FORFEIT_PENALTY`, which is accepted only when no counter is legal. An insufficient recyclable pile for a full penalty draw continues to resolve by elimination; an ordinary one-card DRAW that cannot be supplied remains `UNSPECIFIED_RULE` unchanged.
