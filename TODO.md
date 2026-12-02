# Niko Kadi UI rebuild — handoff status

## Implemented
- Rebuilt the frontend in React Native components and `StyleSheet`, retaining the existing Expo app, API/state/game callbacks and offline engine/bot/persistence logic. Theme selection remains local presentation state and is not added to `RoomConfig` or the protocol.
- Added the shared theme/frame primitives at `apps/mobile/src/components/design/index.tsx`; converted card faces and backs to image-free React Native visuals; gated first render on Fraunces/Nunito font loading and wrapped routes in safe-area context.
- Deleted both card artwork folders after a full-project source reference scan. No card image imports or `<Image>`/`ImageBackground` remain under mobile source.
- Corrected new-table theme selection so the selected theme is applied to the subsequent waiting/game/result route; corrected the displayed “Horse stables” name. Constrained modal contents to the centered 430 px web phone column.
- Updated affected UI test expectations to match the rebuilt copy and state.

## Automated checks — PASS
- `npm run typecheck` — passes (workspace and mobile TypeScript checks).
- `npm run test:mobile` — 6 suites / 49 tests pass.
- Expo Web responds HTTP 200 on port 8081. A 390×844 Chromium screenshot was captured and visually inspected for the welcome screen.

## Visual/state review — partial; do not treat unvisited states as approved
The HTML prototype was inspected as the source reference. The live app was opened in the sandbox browser at desktop dimensions and the welcome, tables and New table modal were inspected; the exact 390×844 capture covers only the welcome screen. The full requested state-by-state comparison, web screenshots, and native device validation were not completed.

| Requested screen | Status versus HTML |
|---|---|
| Welcome | Partial: 390×844 screenshot inspected; no pixel-by-pixel comparison |
| Sign in | Functionality tested; visual comparison not done |
| Create account | Demo verification flow tested; visual comparison not done |
| Verify email | Demo verification flow tested; visual comparison not done |
| Forgot password | Demo reset flow tested; visual comparison not done |
| Tables | Partial: live web state inspected at desktop viewport; exact mobile comparison not done |
| New table | Controls inspected live: 3/4/5 cards and 6/8/10 cap segmented choices; 200-coin buy-in stepper; seven-player pot preview. Regression test verifies selected values submit the unchanged `RoomConfig`. Full 390×844 visual comparison/live backend action not done |
| Waiting room | Not verified in live preview; theme prop wiring is implemented |
| Game table | Interaction/unit tests pass; not captured live at 390×844 |
| Joker color | Not independently verified against the prototype |
| Multi-drop | Not independently verified against the prototype |
| Get coins | Not independently verified against the prototype |
| Result | Result component behavior tested; visual/theme comparison not done |
| Settings | Sound state persistence test passes; visual comparison not done |

| Requested sheet | Status versus HTML |
|---|---|
| Q/8 answer | Not independently verified |
| Ace of Spades request | Request-selection path exists; not independently verified |
| Ace cancel | Cancel-part path exists; not independently verified |
| Ace suit pick | Suit selection behavior tested; visual comparison not done |
| Timeout | No distinct reference timeout sheet verified/implemented as a separate sheet |
| Eliminated | Spectator/elimination messaging exists, but no separate reference elimination sheet verified/implemented |

| Room theme | Waiting room | Game table | Result |
|---|---|---|---|
| Prison | Not visually verified | Not visually verified | Not visually verified |
| Casino | Not visually verified | Not visually verified | Not visually verified |
| Military camp | Not visually verified | Not visually verified | Not visually verified |
| Horse stables | Not visually verified | Not visually verified | Not visually verified |

## Known differences / limitations
- The HTML reference’s complete 14-screen, 6-sheet and 12 theme-state screenshot matrix still needs to be captured and visually compared; this handoff does not claim exact reproduction.
- No live multiplayer backend credentials/data were available to verify create/join/waiting/game-over end to end. The room theme is carried locally, not persisted in server room state, by design.
- New table now uses the prototype’s segmented choices and buy-in stepper. Room capacity is fixed at seven as shown in the prototype; this remains encoded in the existing `RoomConfig` shape without changing the protocol.
- The 390×844 image check covers the welcome page only. Native iOS/Android layout validation is outstanding.
