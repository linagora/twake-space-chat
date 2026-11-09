# UI skills audit (2026-11-09)

A pass of the skills of [emilkowalski/skills](https://github.com/emilkowalski/skills)
(commit 715c180) on `main` at d931e569. Static reading of the code only:
nothing was checked in a browser or on a phone. Each P1 below was checked
again in the code.

Skills run: improve-animations, review-animations, animation-performance,
find-animation-opportunities, remove-animations, choreograph, emil-design-eng,
apple-design, mobile-native, gestures, break-ui, pick-ui-library. Not run:
animate, prototype, animation-vocabulary (no target without a request),
animate-expo, write-swift (other stacks), ask-sonner (Sonner is not used).

## P1, in this repo

| Finding | Where | Fix |
|---|---|---|
| The « … » of a message has no touch path: unguarded `:hover`, no long press on messages (`watchLongPress` only in `RoomRowMenu`) | `ds/MessageBubble/MessageBubble.tsx:27,324` | `@media (hover: hover)` and a long press, shipped together |
| `::first-letter` capitalises Matrix ids (`@Alice:srv`), against D383 | `ds/RoomRow/RoomRow.tsx:421,547`, `ds/MessageBubble/MessageBubble.tsx:480` | `capitalisedName()` |
| An unbreakable Matrix id in a room line scrolls the timeline sideways | `ds/RoomLine/RoomLine.tsx:11` | `overflowWrap: 'anywhere'` |
| A long author name leaves the bubble and pushes the Bot badge out (check live) | `ds/MessageBubble/MessageBubble.tsx:126` | `minWidth: 0` and an ellipsis |
| Timers shift every second | `RecordingBar.tsx:64`, `VoicePlayer.tsx:190`, `AudioPlayer.tsx:138` | `fontVariantNumeric: 'tabular-nums'` |
| Cmd+K, a keyboard action, fades in for 225 ms (MUI default) | `ds/Spotlight/Spotlight.tsx:57` | `transitionDuration={0}` |
| Message « … » menu and emoji pickers keep the MUI Grow: scale 0.75, 280–367 ms, focus after it | `ds/MessageToolbar/MessageToolbar.tsx:345`, `ds/Composer/Composer.tsx:760`, `ui/MessageItem.tsx:461` | 150 ms `EASE_OUT` in, 0 out, none on right click, focus on enter |
| The format toolbar replays its entrance on every room (`key={roomId}` remounts the composer) | `ds/Composer/FormatToolbar.tsx:69`, `ui/ChatPaneTop.tsx:69` | drop `arriving` |

## To decide

- The composer is 15 px (Clément, 2026-10-28): iOS zooms on focus below 16 px. Option: 16 px under `pointer: coarse`.
- `enterNextDelay: 1000` (`app/theme.ts:189`): 0 keeps the 1 s on the first tooltip only.
- Virtuoso for the timeline (set aside by D533): measure the hand-made window first.
- twake-mui `ActionsMenu` (bottom sheet on phones) for the menus: with the design.

## P2, in this repo

- `public/index.html`: no `viewport-fit=cover` nor safe areas; one white `theme-color` in both schemes.
- No `dir="auto"` nor `<bdi>` in `src` (RTL names); polls without the cap of 20 answers of MSC3381; 500 reactions without « +N ».
- 18 hand-placed `<Snackbar>` with 6 durations: one host on the twake-mui Snackbar.
- Info pane: three nested entrances; drop the one of `DetailPage.tsx:42`.
- The theme lacks `motion: { reducedMotion: 'system' }` (MUI 9.5.0 defaults to `'never'`): MUI timers still wait under reduced motion. Belongs in `app/theme.ts`.
- Call window drag writes `left/top` through React state on every `pointermove`: write `transform` through a ref, commit on release (hypothesis).
- `tabular-nums` on the RoomRow time and `UnreadBadge`, and on reaction counts.

## Upstream, twake-mui 19.3.0

- No `sideEffects` field (19.6.0 neither): react-virtuoso and react-spring land in the first page, up to ~50 kB gz.
- `SearchBar` `small` is 14 px: iOS zoom.
- Ripple of 550 ms from scale 0; Tabs indicator on `transition: all`.
- Headings without negative tracking; shadow hairline invisible in dark; Snackbar without `overflow-wrap`.

## Already right

`ds/motion.ts` holds the values of the skills; no `transition: all`, `scale(0)`
or `ease-in` in the app; global reduced motion (D34); pointer capture and
`touch-action` of the call window.
