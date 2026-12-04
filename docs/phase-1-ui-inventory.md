# Phase 1 — Existing UI inventory

## Framework and styling approach

The app is a mobile-first Expo / React Native application using Expo SDK 58, React Native 0.88.1, React 19.3.1, and Expo Router 58.0.32. The route entry at `apps/mobile/src/app/index.tsx` re-exports `AppRoot`; `apps/mobile/src/app/_layout.tsx` loads the Fraunces and Nunito font assets and wraps the router stack in `SafeAreaProvider`.

Presentation is implemented with React Native primitives (`View`, `Text`, `Pressable`, `ScrollView`, `Modal`, `Switch`, and `TextInput`). Styles are primarily local `StyleSheet.create` objects with some inline dynamic style objects. There is no CSS, Tailwind/NativeWind, styled-components, or UI component framework in the mobile app. `apps/mobile/src/components/design/index.tsx` contains a shared component kit and a four-variant `themeTokens` map, but other screens also contain independent hardcoded colors, font choices, dimensions, and component styles. The app uses `expo-linear-gradient` for primary button fills and `react-native-svg` for the ellipse table surface.

## Screen and component inventory

| Name | File | Purpose |
|---|---|---|
| Expo Router entry | `apps/mobile/src/app/index.tsx` | Exports `AppRoot` as the single application route. |
| Root layout / font gate | `apps/mobile/src/app/_layout.tsx` | Loads bundled Fraunces and Nunito faces, provides safe-area context, and mounts the headerless router stack. |
| App flow controller | `apps/mobile/src/AppRoot.tsx` | Chooses sign-in, profile, home, room, online game, offline game, loading/rejoin, and game-result states. Owns auth/network event wiring, error reporting, profile actions, and the selected table theme. |
| Sign-in / welcome | `apps/mobile/src/components/FlowScreens.tsx` (`SignInScreen`) | Welcome state with demo and offline actions, and navigation into the demo account flows. |
| Sign-in form | `apps/mobile/src/components/FlowScreens.tsx` (`SignInScreen`) | Demo email/password sign-in with validation and password visibility toggle. |
| Account creation | `apps/mobile/src/components/FlowScreens.tsx` (`SignInScreen`) | Demo username/email/password registration entry. |
| Verification | `apps/mobile/src/components/FlowScreens.tsx` (`SignInScreen`) | Demo email-verification state, fixed preview code and resend affordance. |
| Password reset / reset sent | `apps/mobile/src/components/FlowScreens.tsx` (`SignInScreen`) | Demo reset-entry and confirmation states. |
| Profile | `apps/mobile/src/components/FlowScreens.tsx` (`ProfileScreen`) | Choose or edit the display name used at tables. |
| Home — tables tab | `apps/mobile/src/components/FlowScreens.tsx` (`HomeScreen`) | Shows wallet balance, theme choice, practice entry, sample tables, room creation/join entry points, and table metadata. |
| Home — coins tab | `apps/mobile/src/components/FlowScreens.tsx` (`HomeScreen`) | Shows demo coin packs and simulated balance changes; no payment is taken. |
| Home — settings tab | `apps/mobile/src/components/FlowScreens.tsx` (`HomeScreen`) | Music, sound and vibration switches, profile entry, and preview terms entry. |
| Create-room modal / settings | `apps/mobile/src/components/FlowScreens.tsx` (`CreateRoomModal`) | Select cards dealt, draw cap, theme and buy-in; validates the configured limits before creating a room. |
| Join-room modal | `apps/mobile/src/components/FlowScreens.tsx` (`JoinRoomModal`) | Enter and validate a six-character room code. |
| Privacy/terms modal | `apps/mobile/src/components/FlowScreens.tsx` (`HomeScreen`) | Displays preview-only privacy and terms copy. |
| Room lobby | `apps/mobile/src/components/FlowScreens.tsx` (`RoomLobbyScreen`) | Copies room code, shows game settings, occupied/open seats and connection state, and exposes host start / leave actions. |
| Online game table | `apps/mobile/src/components/GameTable.tsx` | Shared Kadi table surface: 6–7 seats, player counts, face-down opponent cards, hand selection, draw/discard piles, pot, timer, direction, event messages, action buttons, spectator state and turn state. |
| Card action parameter sheet | `apps/mobile/src/components/GameTable.tsx` (inline in `GameTable`) | Chooses a suit, requested rank, or question/penalty cancellation part before a selected play is submitted. |
| Leave confirmation | `apps/mobile/src/components/GameTable.tsx` (inline in `GameTable`) | Confirms leaving an online table or returning from offline play. |
| Dangerous-draw confirmation | `apps/mobile/src/components/GameTable.tsx` (inline in `GameTable`) | Warns that completing the draw would cross the configured hand-size cap and offers draw-anyway or cancel. |
| Connection overlay | `apps/mobile/src/components/ConnectionOverlay.tsx` | Blocks table actions and explains that the app is reconnecting. |
| Online game-over / winner | `apps/mobile/src/components/GameOverModal.tsx` | Displays winner, pot, payout state, balance, replay eligibility and leave-room action. |
| Offline save-loading state | `apps/mobile/src/offline/OfflinePlay.tsx` | Indicates that the device is being checked for a saved practice game. |
| Offline practice setup | `apps/mobile/src/offline/OfflinePlay.tsx` | Offers Beginner, Intermediate and Expert game presets with bot counts, dealt-card counts and draw caps. |
| Saved-practice panel | `apps/mobile/src/offline/OfflinePlay.tsx` | Opens saved-game details, resumes the saved session, or deletes the local save. |
| Offline game table | `apps/mobile/src/offline/OfflinePlay.tsx` and `apps/mobile/src/components/GameTable.tsx` | Runs the existing engine/bot-backed practice session and renders it through the shared `GameTable`; preserves local persistence and return-to-setup actions. |
| Offline game-over panel | `apps/mobile/src/offline/OfflinePlay.tsx` | Shows practice result and a path to choose another game. |
| App frame | `apps/mobile/src/components/design/index.tsx` (`AppFrame`) | Applies web-width constraint or native safe-area insets around app screens. |
| Screen background | `apps/mobile/src/components/design/index.tsx` (`ScreenBackground`) | Supplies theme background, glow and decorative watermark for setup screens. |
| Room background | `apps/mobile/src/components/design/index.tsx` (`RoomBackground`) | Supplies the theme background/pattern around lobby and table UI. |
| Primary / outline buttons | `apps/mobile/src/components/design/index.tsx` (`PrimaryButton`, `OutlineButton`) | Shared pressable actions with filled-gradient or outlined styles. |
| Text field | `apps/mobile/src/components/design/index.tsx` (`TextField`) | Shared labeled text input with focus state. |
| Screen header | `apps/mobile/src/components/design/index.tsx` (`ScreenHeader`) | Shared back/title/right-action header. |
| Coin pill | `apps/mobile/src/components/design/index.tsx` (`CoinPill`) | Compact coin amount display. |
| Avatar | `apps/mobile/src/components/design/index.tsx` (`Avatar`) | Theme-shaped initials/avatar display for players. |
| Ellipse table | `apps/mobile/src/components/design/index.tsx` (`EllipseTable`) | SVG-rendered outer rail, inner rail and felt surface, with theme motif. |
| Theme card back | `apps/mobile/src/components/design/index.tsx` (`ThemeCardBack`) | CSS-like React Native card-back placeholder with theme motif. |
| Card back | `apps/mobile/src/components/CardBack.tsx` (`CardBack`) | Detailed theme-specific card-back variant with compact, pile and flight sizes. |
| Card face | `apps/mobile/src/components/CardTile.tsx` (`CardFace`) | Noninteractive card face for top-of-discard and other face-up displays. |
| Selectable card | `apps/mobile/src/components/CardTile.tsx` (`CardTile`) | Accessible face-up hand card with selection, dimming, focus and press states. |
| Flow-screen private primitives | `apps/mobile/src/components/FlowScreens.tsx` (`Button`, `Field`, `Brand`, `ScreenTitle`, `Stepper`) | Local button, field, brand/title and buy-in-stepper components used by auth, lobby and home flows. |
| Room-flow modals | `apps/mobile/src/components/FlowScreens.tsx` (`CreateRoomModal`, `JoinRoomModal`) | Local modal components for room creation and joining. |
| Card-face private primitives | `apps/mobile/src/components/CardTile.tsx` (`CornerIndex`, `NumberPips`, `CourtCard`, `CardFaceContent`) | Render corner indices, pip layouts, court placeholder and rank-specific card-face content. |
| Theme token model | `apps/mobile/src/components/design/index.tsx` (`ThemeTokens`, `themeTokens`) | Defines four current visual theme variants and theme-driven surface, text, accent, card-back and seat-shape properties. |

## Phase 1 status

| Item | Status | Notes |
|---|---|---|
| Screen and component inventory | Complete | Includes route-level states, modals, game states and shared visual components. |
| Framework and styling approach | Complete | Expo/React Native, Expo Router and local `StyleSheet.create` styling confirmed from manifests and source. |
| Gameplay and non-UI logic changes | Not started | This phase is audit-only; the redesign brief restricts all implementation to presentation. |
