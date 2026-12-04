# Niko Kadi Design System — Phase 2

## Source and measurement limits

The sole visual source is the 22-image Behance project supplied in the task. Each local WebP is a flattened, landscape screenshot at 1400 × 788 pixels; see the image audit below and the original project page [1]. The files show several environment variants of one game interface. They are not layer exports or a vector design file. Colors and pixel dimensions below are direct samples or visual estimates from these screenshots, not original authored design tokens.

Sampled palette values use a 7 × 7 pixel patch median at the listed source-image coordinate, except where the row says “dominant exact pixel” (most frequent exact RGB in the named crop). Coordinates are in pixels from the top-left of the 1400 × 788 image. Values may vary across gradients, highlights and environmental themes.

## Color palette

| Role / visible use | Hex | Reference and sample location |
|---|---:|---|
| Dark burgundy menu field | `#350002` | [Image 02](../design-reference/behance-02-module-1060467275.webp), (650, 130), median patch. |
| Red mode tile | `#AE331B` | [Image 02](../design-reference/behance-02-module-1060467275.webp), (245, 250), median patch. |
| Blue mode tile | `#135C93` | [Image 02](../design-reference/behance-02-module-1060467275.webp), (590, 250), median patch. |
| Green mode tile | `#5B9F06` | [Image 02](../design-reference/behance-02-module-1060467275.webp), (930, 250), median patch. |
| Gold icon/highlight | `#DDAD3C` | [Image 02](../design-reference/behance-02-module-1060467275.webp), (650, 42), median patch on coin. |
| Gold display lettering | `#FFCB22` | [Image 02](../design-reference/behance-02-module-1060467275.webp), dominant exact pixel in the “ONLINE” display-letter crop (225, 390)–(480, 490). |
| Light HUD lettering | `#FFFFFF` | [Image 02](../design-reference/behance-02-module-1060467275.webp), dominant exact pixel in the player-label crop (115, 10)–(330, 85). |
| Settings panel fill | `#641D1C` | [Image 03](../design-reference/behance-03-module-1060467301.webp), (700, 350), median patch. |
| Settings scrim | `#070201` | [Image 03](../design-reference/behance-03-module-1060467301.webp), (120, 120), median patch. |
| Enabled toggle green | `#62C44E` | [Image 03](../design-reference/behance-03-module-1060467301.webp), (789, 272), median patch. |
| Disabled toggle plum | `#562A40` | [Image 03](../design-reference/behance-03-module-1060467301.webp), (789, 410), median patch. |
| Blue/teal gameplay HUD | `#014857` | [Image 06](../design-reference/behance-06-module-1060467311.webp), (700, 72), median patch on center HUD plate. |
| Blue seat-panel field | `#003D4B` | [Image 06](../design-reference/behance-06-module-1060467311.webp), (85, 545), median patch. |
| Icy table surface | `#B4CDDD` | [Image 06](../design-reference/behance-06-module-1060467311.webp), (330, 520), median patch. |
| Green gameplay HUD | `#1B390B` | [Image 09](../design-reference/behance-09-module-1060467291.webp), (700, 72), median patch on center HUD plate. |
| Dark green felt | `#05311E` | [Image 09](../design-reference/behance-09-module-1060467291.webp), (330, 520), median patch. |
| Orange gameplay HUD | `#893A1A` | [Image 18](../design-reference/behance-18-module-1060467281.webp), (700, 72), median patch on center HUD plate. |
| Desert table surface | `#E19B5E` | [Image 18](../design-reference/behance-18-module-1060467281.webp), (350, 500), median patch. |
| Warm wood rail | `#D75B20` | [Image 19](../design-reference/behance-19-module-1060467277.webp), (680, 190), median patch. |
| Green felt, rectangular table | `#266830` | [Image 19](../design-reference/behance-19-module-1060467277.webp), (800, 300), median patch. |
| Card face | `#FDFFFF` | [Image 06](../design-reference/behance-06-module-1060467311.webp), (600, 380), median patch on a face-up card. |
| Red suit print | `#D6002A` | [Image 06](../design-reference/behance-06-module-1060467311.webp), dominant exact pixel in the central face-card crop (535, 300)–(750, 520). |
| Black suit/letter print | `#1A1A1A` | [Image 02](../design-reference/behance-02-module-1060467275.webp), dominant exact dark pixel in the card-art crop (225, 225)–(485, 405). |

This is a multi-skin palette, not one flat screen background: the home/settings surfaces are burgundy and gold, while gameplay HUD and felt colors change with the illustrated environment. The references do not map their six named world/table variants to the four existing app theme keys; see Open questions.

## Typography

The raster lettering is visibly game-like: condensed, angular, all-capital labels with square or clipped terminals; display headings have a thick yellow/gold face, dark outline and orange/red dimensional shadow. Small HUD labels and player names use a block/pixel-like uppercase face with a dark edge or shadow. The numeric HUD is heavy and squared. Card indices use conventional playing-card lettering rather than the HUD face. We cannot identify the actual font family from rendered pixels, and no font files or metadata are supplied.

Approximate visible text heights at the reference’s native 1400 × 788 scale are: major mode/table headings 38–50 px; HUD headings and labels 22–30 px; player names, card counts and small HUD values 18–24 px. These are visual estimates, not font-size metadata. Heading and numeric weights appear extra-bold/black; compact labels are bold. The exact typeface and scalable phone sizes remain open questions.

## Shape, spacing and depth

The source uses rounded, raised game controls rather than flat web-style boxes. Mode tiles are upright rounded rectangles with patterned fill, bright colored rim and a dark lower shadow. HUD counters are compact dark capsules with colored outlines and glossy icon medallions. Settings is a centered burgundy rounded rectangle with a thin gold edge over a strong near-black scrim. The player panels are compact dark plaques with a circular avatar medallion overlapping the top edge. Some table rails are elliptical; others are polygonal or rectangular. Repeated table examples use a thick beveled outer rail, a finer inner line and a broad felt center.

Approximate corner radii at the 1400 × 788 reference scale: mode cards and playing cards 10–16 px; seat plaques 12–20 px; settings panel 20–28 px. Circular icon/avatar/chip elements use a fully round edge. HUD pills use a capsule radius. These are measured visual ranges; the raster images do not expose source component values.

No single authored spacing grid is visible. Approximate source-image gaps are 8–16 px inside control rows, 16–28 px between related controls/cards, and 28–48 px between major screen groups. The composition uses generous empty table space, a narrow top HUD strip, side-mounted player/currency panels in several scenes and a bottom-aligned fanned hand. These ranges are source-image observations only; portrait-phone spacing is not shown and must be adapted to the app’s viewport.

Depth is prominent and layered: dark offset shadows under cards, badges and panels; a crisp inner highlight on raised rims; metallic/gold edge shine; thick title outlines and warm extruded title shadows; and soft environmental bloom around selected tiles. Gameplay table rails have broad beveled highlights and dark undersides. These treatments are visible, unlike generic dashed outlines or low-contrast flat cards; no additional effects are specified here.

## Component vocabulary

| Component | Visible treatment | Reference files |
|---|---|---|
| Loading / knockout banner | Large gold score plaque, red inset label, illuminated gold border, stars/cards/chips, progress bar and compact pixel-style tip. | [01](../design-reference/behance-01-module-1060467299.webp) |
| Main menu / mode tiles | Top player, level and currency strip; large red, blue and green patterned mode tiles with neon edge light and embossed titles; bottom daily-challenge cards. | [02](../design-reference/behance-02-module-1060467275.webp) |
| Settings modal | Burgundy rounded panel with fine gold rim, divider rows, white icon/label pairs, colored on/off switches, close and leave controls; background is strongly dimmed. | [03](../design-reference/behance-03-module-1060467301.webp) |
| Quest/world selection | Blue header bar, centered raised title tab, framed world cards, bright border for the selected world, subdued locked worlds, star ratings and home icon. | [04](../design-reference/behance-04-module-1060467271.webp) |
| World map and level markers | Full-bleed illustrated environment, numbered shield/medal markers with gold wings and three stars, connected path/terrain landmarks. | [05](../design-reference/behance-05-module-1060467273.webp), [08](../design-reference/behance-08-module-1060467269.webp), [11](../design-reference/behance-11-module-1060467297.webp), [14](../design-reference/behance-14-module-1060467287.webp), [17](../design-reference/behance-17-module-1060467305.webp), [20](../design-reference/behance-20-module-1060467283.webp) |
| Gameplay HUD | Continuous color-coded upper strip; home/settings circular controls; level, suit/title and score capsules; currency/heart/star counters in outlined dark capsules. | [06](../design-reference/behance-06-module-1060467311.webp), [09](../design-reference/behance-09-module-1060467291.webp), [12](../design-reference/behance-12-module-1060467295.webp), [18](../design-reference/behance-18-module-1060467281.webp), [21](../design-reference/behance-21-module-1060467279.webp), [22](../design-reference/behance-22-module-1060467315.webp) |
| Poker table and felt | Thick glossy rail around broad felt, often with a fine inner boundary; oval, octagonal, diamond-like or rectangular versions, set against a themed environment. | [06](../design-reference/behance-06-module-1060467311.webp), [07](../design-reference/behance-07-module-1060467285.webp), [09](../design-reference/behance-09-module-1060467291.webp), [10](../design-reference/behance-10-module-1060467289.webp), [12](../design-reference/behance-12-module-1060467295.webp), [13](../design-reference/behance-13-module-1060467293.webp), [15](../design-reference/behance-15-module-1060467267.webp), [16](../design-reference/behance-16-module-1060467307.webp), [18](../design-reference/behance-18-module-1060467281.webp), [19](../design-reference/behance-19-module-1060467277.webp), [21](../design-reference/behance-21-module-1060467279.webp), [22](../design-reference/behance-22-module-1060467315.webp) |
| Seat / avatar panel | Dark, raised compact plaque; circular character portrait or silhouette medallion overlaps its upper edge; name and hand-count labels use environment accent colors. | [06](../design-reference/behance-06-module-1060467311.webp), [09](../design-reference/behance-09-module-1060467291.webp), [12](../design-reference/behance-12-module-1060467295.webp), [18](../design-reference/behance-18-module-1060467281.webp), [19](../design-reference/behance-19-module-1060467277.webp), [21](../design-reference/behance-21-module-1060467279.webp), [22](../design-reference/behance-22-module-1060467315.webp) |
| Cards and player hand | White rounded faces, printed red/black suit and rank, mirrored corner indices, number-card pips and illustrated court faces; cards overlap in a shallow fan, with slight individual rotation. | [02](../design-reference/behance-02-module-1060467275.webp), [06](../design-reference/behance-06-module-1060467311.webp), [07](../design-reference/behance-07-module-1060467285.webp), [09](../design-reference/behance-09-module-1060467291.webp), [12](../design-reference/behance-12-module-1060467295.webp), [13](../design-reference/behance-13-module-1060467293.webp), [15](../design-reference/behance-15-module-1060467267.webp), [16](../design-reference/behance-16-module-1060467307.webp), [18](../design-reference/behance-18-module-1060467281.webp), [19](../design-reference/behance-19-module-1060467277.webp), [21](../design-reference/behance-21-module-1060467279.webp), [22](../design-reference/behance-22-module-1060467315.webp) |
| Chips / coin counters | Coin balance uses round gold medallion and dark capsule; table chips are circular, stacked in colored groups with bright edge stripes and cast shadows. | [02](../design-reference/behance-02-module-1060467275.webp), [06](../design-reference/behance-06-module-1060467311.webp), [07](../design-reference/behance-07-module-1060467285.webp), [19](../design-reference/behance-19-module-1060467277.webp) |
| Icons and badges | Dimensional gold home, gear, trophy, star, heart and coin pictograms; simple white line/filled action icons in settings; world levels use shield/wing medals and stars. | [01](../design-reference/behance-01-module-1060467299.webp), [02](../design-reference/behance-02-module-1060467275.webp), [03](../design-reference/behance-03-module-1060467301.webp), [04](../design-reference/behance-04-module-1060467271.webp), [05](../design-reference/behance-05-module-1060467273.webp), [06](../design-reference/behance-06-module-1060467311.webp) |
| Environmental table variants | Shared HUD/seat/card vocabulary over ice, jungle, dragon, coastal, desert and green-land scenes; table geometry and palette vary by scene. | [06–07](../design-reference/behance-06-module-1060467311.webp), [09–10](../design-reference/behance-09-module-1060467291.webp), [12–13](../design-reference/behance-12-module-1060467295.webp), [15–16](../design-reference/behance-15-module-1060467267.webp), [18–19](../design-reference/behance-18-module-1060467281.webp), [21–22](../design-reference/behance-21-module-1060467279.webp) |

The gameplay screenshots show two opposing seat panels plus one bottom player hand (three visible positions), not the six-to-seven Kadi seats required by the app. The app’s table must retain the existing seat count and Kadi controls; repeating the reference seat vocabulary around a phone layout is an adaptation, not a claim that the source demonstrates that arrangement.

## Image audit

Each image link points to the local, 1400 × 788 WebP reference file. The source page provides no separate layer or asset files [1].

| No. | Local reference | Screen / components observed |
|---:|---|---|
| 01 | [behance-01-module-1060467299.webp](../design-reference/behance-01-module-1060467299.webp) | Knockout/loading, illuminated score plaque, cards, chips, progress meter and tip. |
| 02 | [behance-02-module-1060467275.webp](../design-reference/behance-02-module-1060467275.webp) | Main menu, account/currency HUD, mode tiles, daily challenges. |
| 03 | [behance-03-module-1060467301.webp](../design-reference/behance-03-module-1060467301.webp) | Settings modal, sound/music/haptic controls and leave action. |
| 04 | [behance-04-module-1060467271.webp](../design-reference/behance-04-module-1060467271.webp) | Quest/world selection, framed world previews, stars and home control. |
| 05 | [behance-05-module-1060467273.webp](../design-reference/behance-05-module-1060467273.webp) | Snow/ice illustrated level map and stage medals. |
| 06 | [behance-06-module-1060467311.webp](../design-reference/behance-06-module-1060467311.webp) | Icy gameplay table, blue HUD, two seat panels, face cards and fanned hand. |
| 07 | [behance-07-module-1060467285.webp](../design-reference/behance-07-module-1060467285.webp) | Ice/wood raised table with chip stacks, seat panels, cards and hand. |
| 08 | [behance-08-module-1060467269.webp](../design-reference/behance-08-module-1060467269.webp) | Jungle path/map and stage medals. |
| 09 | [behance-09-module-1060467291.webp](../design-reference/behance-09-module-1060467291.webp) | Green oval table in jungle environment, green HUD and seat plaques. |
| 10 | [behance-10-module-1060467289.webp](../design-reference/behance-10-module-1060467289.webp) | Octagonal green table with wood/cream rail and dense foliage. |
| 11 | [behance-11-module-1060467297.webp](../design-reference/behance-11-module-1060467297.webp) | Dragon-city map, ornamental border and stage medals. |
| 12 | [behance-12-module-1060467295.webp](../design-reference/behance-12-module-1060467295.webp) | Teal/blue oval gameplay rail with dragon environment and player HUD. |
| 13 | [behance-13-module-1060467293.webp](../design-reference/behance-13-module-1060467293.webp) | Wood/teal diamond-shaped table in dragon environment. |
| 14 | [behance-14-module-1060467287.webp](../design-reference/behance-14-module-1060467287.webp) | Seaside/island map with coastal course and stage medals. |
| 15 | [behance-15-module-1060467267.webp](../design-reference/behance-15-module-1060467267.webp) | Turquoise oval table in tropical island scene. |
| 16 | [behance-16-module-1060467307.webp](../design-reference/behance-16-module-1060467307.webp) | Light-blue table on a sandy beach, coastal props and seat plaques. |
| 17 | [behance-17-module-1060467305.webp](../design-reference/behance-17-module-1060467305.webp) | Desert map, course landmarks and stage medals. |
| 18 | [behance-18-module-1060467281.webp](../design-reference/behance-18-module-1060467281.webp) | Orange desert table, brown/orange HUD and seat panels. |
| 19 | [behance-19-module-1060467277.webp](../design-reference/behance-19-module-1060467277.webp) | Rectangular green felt/wood table, chip stacks, cards and hand. |
| 20 | [behance-20-module-1060467283.webp](../design-reference/behance-20-module-1060467283.webp) | Tropical island/jungle map and stage markers. |
| 21 | [behance-21-module-1060467279.webp](../design-reference/behance-21-module-1060467279.webp) | Green oval gameplay table over forest map, HUD and seat panels. |
| 22 | [behance-22-module-1060467315.webp](../design-reference/behance-22-module-1060467315.webp) | Dark green round table, pale/gold rail, jungle border and seat panels. |

## Derived screens

These existing app screens and states have no direct equivalent in the reference screenshots. They must use the reference’s visible component vocabulary and retain their existing behavior:

- Email sign-in, account creation, verification and password-reset states.
- Profile/display-name selection and editing.
- Coin-pack/store screen; the reference shows currency counters and plus buttons but no store or purchase flow.
- Create-room and join-room dialogs; room settings for dealt cards, draw cap, theme and buy-in.
- Multiplayer room lobby, room-code display, seat availability, host controls and connection state.
- Offline difficulty selection, saved-practice resume/delete/loading states and offline result.
- Online/offline game-over and winner/payout states; image 01 is a knockout/loading treatment, not a complete Kadi result screen.
- Niko Kadi call alert and its response/action state.
- Privacy/terms, leave-table confirmation, dangerous-draw confirmation, connection/reconnect overlay and card-action parameter sheet.
- Kadi-only table states and controls absent from poker references: draw and discard piles/counters, pot, 15-second timer, direction indicator, six-to-seven seats, question/penalty choices and Niko Kadi action. Reuse the pictured table, card, seat, chip, HUD and button vocabulary; do not introduce new visual styles.

## Open questions

1. **Typeface.** The source is flattened artwork, so the exact display-font family cannot be identified and no font asset is supplied. Please provide the intended font file/name, or authorize selecting a visually close block/game typeface.
2. **Theme mapping.** The current app has four theme keys (`prison`, `casino`, `military`, `ranch`); the references show six environments (Iceland, Jungle, Dragon City, Seabreeze, Desert and Green Land) and several table geometries. Please supply the four-key-to-reference mapping, or authorize a proposed mapping that preserves the existing theme choices.
3. **Standalone art.** The supplied images are flattened screenshots. They do not include isolated transparent table, avatar, chip, button or card assets, and they show only a subset of card faces. If standalone exports exist, please provide them. Otherwise confirm that the UI may be rebuilt from React Native components using the screenshots’ visible shapes and styles, with only clean crops reused where they do not contain baked-in text or state.
4. **Phone orientation and art direction.** Every reference is 16:9 landscape, while the app is mobile-first and final evidence must use a phone-sized viewport. Please choose portrait adaptation or landscape gameplay on phones. If no preference, the existing app’s portrait orientation should be retained.
5. **Card backs.** The gameplay references show face-up cards and opponent count panels, but no identifiable card back. The existing app exposes face-down opponent cards. Please provide a card-back asset or authorize a reference-derived back treatment; otherwise the exact back design remains unresolved.
6. **Measurement precision.** The reference files do not expose authored spacing, font-size or radius tokens. The values above are visual estimates at screenshot scale. If exact source tokens exist, please provide them; otherwise the estimates can guide a responsive implementation and remain marked as estimates.

## References

[1]: https://www.behance.net/gallery/187539501/2D-Poker-Game-%28UI-UX-Full-Game-Assets-Design%29 "2D Poker Game UI UX Full Game Assets Design"
