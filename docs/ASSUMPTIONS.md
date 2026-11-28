# Assumptions

1. Setup draws the top card from the shuffled pile until its rank is 4–7. Skipped cards return to the pile, which is reshuffled.
2. SUIT, COLOR and REQUEST requirements persist until a satisfying card is played or a request half is cancelled.
3. Requests may target only the 52 non-Joker cards.

4. Display names are trimmed and must match `^[\p{L}\p{N} _-]{3,20}$` using Unicode matching.
5. Profile PATCH and failed room-join attempts are limited to 10 per user per 60 seconds; limiter state is in memory.
6. JWT verification allows five seconds of clock tolerance.
7. A socket token is verified at handshake only and is not re-verified while the socket remains open.
8. A profile change affects future room create/join operations but does not rename members in rooms already joined.

## Mobile client choices not confirmed by the owner
9. The development JWT paste screen is the only sign-in flow; tokens remain in memory.
10. The client enforces the specified Ace-first selection limitation even though the server remains authoritative for legality.
11. Draw is enabled when a pending effect exists or the server-provided `legalCardIds` list is empty.
12. The countdown uses the device clock and does not correct for server clock skew.
13. The direction indicator uses `+1` for clockwise and `-1` for counter-clockwise.

## Server resilience choices not confirmed by the owner
14. A leaving current seat clears any pending penalty or answer, and the next seat plays with the requirement unchanged.
15. Explicit leavers are dropped from the room; eliminated and removed players stay.
16. Disconnected members are dropped at `room:start` and are not charged.
17. After a restart, an overdue deadline triggers one TIMEOUT immediately.
18. The Socket.IO heartbeat uses a 10-second interval and a 5-second timeout.
19. The server runs as a single instance only.


## Release-verification choices not confirmed by the owner
20. The load target is 100 rooms × 7 bots (700 sockets), exercised back-to-back for five minutes, with zero connection failures and non-rule errors, loopback acknowledgement p95 below 200 ms, and RSS growth below 20% from minute one to minute five.
21. E2E/load bots randomly choose a server-provided legal card, apply the specified Ace parameters, call Niko Kadi when eligible, attempt a whole hand of Normal cards after Kadi when applicable and fall back to one legal card, retry a different action for `UNSPECIFIED_RULE`, and use the deadline timeout when no action is accepted.
22. `GET /ready` uses a two-second overall PostgreSQL/Redis probe timeout and returns a generic dependency-unavailable message without details.
23. CI is split into `unit`, `e2e`, default-branch-push-only `docker-e2e`, and `audit` jobs, with branch-scoped supersession cancellation.
24. The server container uses the `node:20-slim` base image for build, production-dependency, and runtime stages.
25. GitHub Actions versions selected: `actions/checkout@v4` and `actions/setup-node@v4`.


## Offline play defaults not confirmed by the owner

25. Offline presets use the specification defaults: BEGINNER has 1 bot, 5 cards per player, drawCap 10 and reward 20; INTERMEDIATE has 2 bots, 4 cards, drawCap 9 and reward 50; EXPERT has 3 bots, 3 cards, drawCap 8 and reward 100.
