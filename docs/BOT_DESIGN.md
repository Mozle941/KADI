# Bot design

All decisions use only the bot's `GameView`, the engine-provided `legalCardIds`, the bot's own hand, accumulated public observations, and its injected RNG. Engine state, opponent hands, draw-pile order, system time and ambient randomness are not used. Legal IDs are authoritative for a first play; when none are available, a bot draws only if the engine view permits drawing (pending effect or empty legal list).

## BEGINNER

Decision order: draw if allowed and no legal play; otherwise choose uniformly from legal cards with the injected RNG, then play one card. `wantsKadi` uses a 50% RNG threshold in an available Kadi window. Ties require no further resolution because selection is uniform.

## INTERMEDIATE

Decision order: resolve pending DRAW counters first; answer an ANSWER with a valid 4–7 of the required suit or a matching Q/8; otherwise choose a legal play by score. Counter cards receive positive weights; powers are preserved when the hand is large and a counter remains. Penalty plays are discounted when their projected total meets or exceeds `drawCap - handSize`. Eligible ordinary cards are ordered into a same-rank/same-suit proposal chain; the offline runner is responsible for trimming a rejected suffix. Aces choose the most represented suit and supply engine-required request/cancellation parameters. Stable ties use card ID. A bot with a single Normal card calls Kadi when an opportunity exists.

## EXPERT

Uses the Intermediate ordering plus public hand counts and public played-card observations. A reshuffle clears the public played set. It gives extra weight to penalties/answer cards when an opponent has few cards, and to penalties that can eliminate a player under the public hand count and draw cap. For Ace of Spades it requests the exact suit and rank of one Normal card still in its hand. Calls Kadi at the earliest available valid window. Remaining ties use card ID.

The engine is authoritative for the first-card legal IDs and action validation. No bot has access to hidden hands or draw-pile order. The engine ruling permitting Ace of Spades against REQUEST is followed, since a DRAW in that state would be rejected when a legal card is held.

When a bot cannot satisfy the finish preconditions—because its sole card is non-Normal or it has not publicly observed a successful Kadi call—it returns `STUCK` with `NO_ENGINE_VALID_ACTION`. It does not attempt the finish because the engine rejects it, and it does not draw because the engine rejects drawing while a legal card is held. During a pending DRAW penalty, the bot must play a legal counter if it has one. If it has none, it submits `FORFEIT_PENALTY`; the engine eliminates that player, preserves card order, clears the penalty and advances play. If recycling still cannot satisfy a full penalty draw, the engine also eliminates the drawing player without a partial draw. Other rejected actions remain errors; the offline runner does not retry or invent a rule exception.
