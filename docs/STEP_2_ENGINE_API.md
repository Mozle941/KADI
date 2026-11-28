# Step 2 — Engine API (reconciled with step 1)

Import from the workspace package `@street/engine` after adding it to the root workspace dependencies.

- `createGame(config, playerIds, starterSeat, rng, now): GameState`
- `config` is the exported `GameConfig`: `{ players, cardsPerPlayer, drawCap, turnSeconds: 15 }`. The server derives `players` from the current join-ordered member list and copies the room's `cardsPerPlayer` and `drawCap`.
- `applyAction(state, action, now, rng)` returns `{ ok: true; state; events } | { ok: false; error }`. The fourth `rng` argument is required; there is no deterministic fallback for reshuffles.
- `legalCardIds(state, seat): string[]`
- `viewFor(state, seat): GameView`. It returns every player's seat/status/count, the requesting player's hand, and an empty `hand` array for every other player. It exposes the draw-pile count, discard-pile count, and visible top discard card, but not either pile's card order or any opponent card identities.
- `Action` is `PLAY { seat, items } | DRAW { seat } | FORFEIT_PENALTY { seat } | CALL_KADI { seat } | TIMEOUT { seat }`. `FORFEIT_PENALTY` is accepted only for the current player while a DRAW penalty is pending and no legal counter-card exists.
- `GameState` contains `phase: 'PLAYING' | 'FINISHED'` and `winnerSeat: number | null`. `Event` reports `ELIMINATED` with reason `NO_PENALTY_COUNTER` for a validated penalty forfeit, or `INSUFFICIENT_PENALTY` when recycled cards cannot satisfy a pending DRAW; both eliminate the player without a partial draw and advance the turn.
- `EngineError`: `NOT_YOUR_TURN`, `CARD_NOT_IN_HAND`, `ILLEGAL_PLAY`, `MISSING_PARAM`, `FINISH_NOT_ALLOWED`, `KADI_WINDOW_CLOSED`, `TIMEOUT_NOT_DUE`, `GAME_FINISHED`, `UNSPECIFIED_RULE`. Drawing is allowed on a normal turn even when legal plays exist; pending DRAW and ANSWER effects retain their full-penalty and one-card draw rules.
- Ace of Spades `request` parameters must identify a Normal card (4–7, 9, or 10) in the requester's remaining hand. A power-card request or a card not held by the requester returns `ILLEGAL_PLAY`; `legalCardIds` omits Ace of Spades when no held Normal card can be requested.

The server keeps the prompt's room configuration separate from `GameConfig`; `maxPlayers`, `buyIn`, host and membership are server concepts, not engine inputs. Server-side room validation enforces `cardsPerPlayer < drawCap <= 10` as instructed by the confirmed step-2 room rules. The current engine behaviors and resolved edge cases are documented in `docs/RULES.md`.
