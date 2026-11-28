# Niko Kadi codebase audit — 2026-11-26

**Stack:** npm-workspace monorepo; Expo Router / React Native 0.88 / React 19 / TypeScript mobile client; TypeScript Node server using Fastify and Socket.IO; PostgreSQL and Redis adapters; shared TypeScript game engine and bot package.

## Findings

| # | Severity | File:line | Bug or broken workflow | Fix |
|---|---|---|---|---|
| 1 | High | `apps/mobile/src/components/FlowScreens.tsx:70–88`; `apps/mobile/src/AppRoot.tsx:236–243`; `apps/mobile/src/auth.ts:7–28` | Signup, verification, password reset and login are preview/demo flows; they do not create accounts, send email or establish a production-authenticated session. This does not satisfy the brief’s user-login workflow. | Not changed: a production identity/session issuer and email-delivery path are not specified. See decision 1. |
| 2 | High | `apps/mobile/src/offline/OfflinePlay.tsx:211–235` | The brief says offline coins feed online campaigns, but offline games explicitly award no coins and no server-verified reward-claim path exists. Crediting client-computed results would be insecure. | Not changed: reward conversion and validation policy need a decision before an authoritative claim flow can be implemented. See decision 2. |
| 3 | Medium | `apps/server/src/server.ts:105–118` | Lobby members were serialized with `seat: null`, while the lobby UI renders occupants by seat number; occupied seats therefore appeared open. | Fixed: lobby members now receive temporary join-order seat numbers; active-game seat assignment remains game-derived. Regression test added. |
| 4 | Medium | `apps/mobile/src/components/GameOverModal.tsx:27`; server authorization at `apps/server/src/server.ts:568–570` | The server permits the previous winner to start the rematch even when they are not host, but the modal exposed “Play again” only to the host. | Fixed: the previous winner or host sees the rematch action. Regression test added for a non-host winner. |
| 5 | Medium | `apps/server/src/server.ts:424–436, 674–684`; `apps/mobile/src/AppRoot.tsx:110–111, 258` | Reconnect-state restoration errors were swallowed, leaving a player stuck rejoining; disconnect persistence failures could reject without a handler. | Fixed: reconnect failures emit a typed client event, display an error and retry action; disconnect update rejections are logged. Server failure-path tests added. |
| 6 | Medium | `apps/mobile/app.json:14–24` | iOS bundle identifier and Android package name remain `OWNER_PLACEHOLDER_…`, so a correct distributable native app identity cannot be established. | Icon placeholders were replaced with existing local asset paths. Native identifiers remain unchanged pending owner choice. See decision 4. |
| 7 | Needs decision | `packages/engine/src/index.ts:263–267`; `packages/engine/test/engine.test.ts:134–153` | The engine requires an Ace of Spades request to name a normal card currently held by the requester. This matches an earlier explicit rule decision, while the attached brief says only “requests a specific card” and does not repeat the holding restriction. | No rule change made. See decision 3. |
| 8 | Medium | `apps/mobile/src/components/FlowScreens.tsx:101–107, 126` | The home screen renders fixed example table codes with active “Join” buttons, but the server creates random room codes and has no matching seeded rooms or public-table listing; those example joins return `ROOM_NOT_FOUND`. | Not changed: confirm whether these cards are preview-only (remove/disable their Join actions) or should become a live room directory. See decision 5. |
| 9 | Needs decision | `apps/mobile/src/components/FlowScreens.tsx:145–148`; `apps/server/src/server.ts:587` | The buy-in amount is selected in room creation and stored in room config; it is escrowed when the game starts. The brief’s “Buy-in set at game start” could mean choose the amount then, rather than only charge it then. | No contract/UI change made pending clarification of the intended selection point. See decision 6. |

## Needs decision

| # | Question | Options |
|---|---|---|
| 1 | Which production identity and email-delivery provider should signup/login, verification and password reset use? | Supply an existing JWT/OIDC provider and email sender; authorize a specified in-server account implementation plus email service; or keep authentication demo-only for this release. |
| 2 | How should offline practice awards become online coins, and what anti-tamper rules apply? | Keep offline games reward-free; or define award amounts/limits and authorize a server-verifiable claim mechanism (including replay validation and duplicate-claim handling). Client-reported balances/results must not be trusted. |
| 3 | Does an Ace of Spades request require the requester to hold the requested normal card? | Keep the earlier rule (must hold the requested normal card); or explicitly allow requesting a normal card not held. The current code enforces the first option. |
| 4 | What unique iOS bundle identifier and Android package name should be used? | Provide existing identifiers to preserve an established app identity; or authorize new reverse-domain identifiers. I did not invent either value. |
| 5 | What should the hardcoded example table cards do? | Keep them as preview cards without an active Join CTA; or implement a live server-backed table directory. The current fixed room codes are not created by the server. |
| 6 | Should the buy-in merely be charged at game start, or should the host choose/change its amount at that point? | Keep selection at room creation and escrow at start (current); or move selection to the start/rematch flow (the stricter reading of the brief). |

## Verification

| Command/check | Result |
|---|---|
| `npm run typecheck` | Pass (root and mobile TypeScript checks). |
| `npm test -- --reporter=dot` | Pass: 8 files, 97 tests passed, 3 skipped. The skipped checks are PostgreSQL migrations/profile-store and Redis room-store checks; `TEST_DATABASE_URL`, `DATABASE_URL`, and `REDIS_URL` were unset. |
| `npm run test:mobile -- --runInBand` | Pass: 6 suites, 48 tests. |
| `npm run e2e` | Pass: 10/10 E2E tests, including seeded games, reconnect, leave, settlement, and rematch paths. |
| `npx expo config --json` plus resolved config/asset-path validation | Pass: app name resolves to “Niko Kadi”; every configured icon/favicon path exists. iOS/Android identifiers still resolve to placeholders. |
| `npx expo export --platform web --output-dir /tmp/niko-kadi-web-export` | Pass: web bundle exported to `/tmp/niko-kadi-web-export`. |
| `npm audit --omit=dev --audit-level=high` | Pass at the CI threshold (exit 0); 20 moderate, 0 high and 0 critical advisories were reported. No dependency changes were made. |
| `npm run e2e:docker` | Not run to completion: blocked because the Docker CLI is not installed (`docker: command not found`). |

**Unverified:** PostgreSQL/Redis-backed contract and migration checks; Docker E2E; iOS/Android native builds (platform IDs are placeholders); a production signup/login and email flow; offline-to-online reward claims. The checked-in CI workflow has unit, E2E, conditional Docker E2E and dependency-audit jobs, but no deployment job. No full hosted CI run was started.

## Diff summary

Changed source/config/test files: `apps/mobile/app.json`, `apps/server/src/server.ts`, `apps/server/test/server.test.ts`, `apps/mobile/src/protocol.ts`, `apps/mobile/src/AppRoot.tsx`, `apps/mobile/src/components/GameOverModal.tsx`, and `apps/mobile/src/components/components.test.tsx`. Added this report as `AUDIT_REPORT.md`. The app display name is “Niko Kadi”; existing icon assets are now referenced instead of placeholder paths.

The workspace has no Git metadata or baseline, so an exact added/removed line count cannot be calculated without inventing a diff. No commit/checkpoint was created.
