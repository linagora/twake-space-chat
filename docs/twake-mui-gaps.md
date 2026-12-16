# twake-mui gaps

Components built in `src/ds/` because twake-mui has none. Each is meant to move
to twake-ui or disappear (twake-react-app section 5).

| Component | Usage | Used meanwhile | What twake-ui would need |
|---|---|---|---|
| `ChatShell` | Frame of the chat screen: grey background, white rounded panes | Raw MUI `Box` | A layout with a navigation pane, a main area and an optional side pane |
| `AppBar` | App bar of Twake Chat without a Twake platform: logo, help, Twake apps, account (with one, `@linagora/twake-bar` draws the bar, D64) | MUI `AppBar` + `Toolbar`, the logo of twake-on-matrix as an image | A Twake app bar that works without a platform (twake-bar needs the SDK; no Twake Chat logo in twake-icons) |
| `NavRail` | Rail of the sections: icon above label, current item on a pill | `ButtonBase` + `Typography` | A navigation rail (twake-mui `Nav` is a sidebar of rows) |
| `Stack` | Flex layout with theme spacing, so that screens need no `sx` | Raw MUI `Box` | A `Stack` that takes spacing props (MUI's needs `sx` for padding) |
| `PaneHeader` | Avatar, title, subtitle and actions of a pane | `Box` + `Typography` | A pane header |
| `RoomRow` | A conversation in the list: last message, time, unread badge or ticks, mute icon | `ListItemButton` | A list row with a counter badge |
| `ReadTicks` | One tick sent, two read, after a message of the user | Material `done` / `done_all` paths in `src/ds/icons.tsx` (none in twake-icons, nor a crossed-out speaker) | Read-receipt icons |
| `SectionTitle` | Light title of a group of a list | `Typography` | A `ListSubheader` without its band |
| `MessageBubble` | A message, grouped by author | Raw MUI `Box` | A chat bubble with author, time and status |
| `ImagePreview` | An image in a message, its place kept while it loads | `ButtonBase` + `Skeleton` | An image attachment preview |
| `ImageViewer` | Full-screen viewer for attachments and custom avatars, with the round `PhotoButton` as the avatar trigger | twake-mui `Dialog`, `ButtonBase` and the shared icon action | A media viewer with optional download and gallery controls, and a backdrop for avatar previews |
| `VideoPreview` | A video in a message, played in place, with its length | `Box` + `<video>` + `Skeleton` | A video attachment preview |
| `CallStage` | A call: grid of people and shared screens, controls under it | Raw MUI `Box` + `IconButton` | A call layout |
| `ConsentBar` | A question at the bottom of the screen that hides nothing | `Paper` | A consent banner |
| `DropZone` | A pane that takes dropped files, with a veil while they are dragged | Raw MUI `Box` | A file drop zone |
| `NewMessagesDivider` | « New messages » line above the first unread message | `Divider` | A timeline divider with a label |
| `QrCode` | A QR code drawn as SVG from bytes (verification by another device), the library loaded when first needed | Raw MUI `Box` + `qrcode-generator` | A QR code |
| `CameraScanner` | The camera, read for a QR code (verification by another device), `jsqr` loaded when first needed | Raw MUI `Box` as `video` | A barcode scanner |
| `EmojiPicker` | Grid of emojis by category, one tab stop, arrows inside | `ButtonBase` grid | An emoji picker |
| `DayDivider` | « Today », « Monday 5 October » between the messages of two days | `Divider` | A date separator |
| `SearchField` | The SearchBar of twake-mui with a background that follows the dark theme (its root reads `theme.palette`, not `theme.vars`) | `SearchBar` | SearchBar fixed for CSS-variable colour schemes, then remove |
| `BotBadge` | « Bot » beside the name of an author or a profile that is a bot | Raw MUI `Box` | A small tag / label |
| `MessageToolbar` | Actions floating over a message (quick reactions, reply, edit, delete) | `Paper` + `IconButton` | A message action bar |
| `ReactionChips` | Reactions under a message, one chip per emoji, own ones highlighted | `Chip` | A reaction list |
| `ThreadCard` | Card of a thread under its root message (Discord style) | `ButtonBase` | A thread preview card |
| `Timeline` | Scrolling list of messages that knows when the reader is at the bottom | Raw MUI `Box` | A chat log |
| `Composer` | Message input with attachment, send, reply/edit banner and « @ » / « / » completion (people, bot commands; ARIA combobox) | `InputBase` + `IconButton` + `Paper` | A chat composer with mentions |
| `PanelTile` | Square action of the info panel, icon above label | `ButtonBase` | A tile button |
| `PanelCard` | Block of the info panel, title above content | Raw MUI `Box` | An info card |
| `DetailPage` | A page in place of the conversation (room info, D75): fixed header, scrolling body; `KeptPane` keeps the conversation mounted under it | Raw MUI `Box` | A master-detail page |
| `MediaGrid` | The media of a room, square tiles edge to edge, five a row | Raw MUI `Box` + `ButtonBase` | An image grid |
| `LinkRow` | A shared link: picture or initial, title, description, URL | Raw MUI `Box` + `Link` | A link preview row |
| `CenteredState` | A message centred in its area (sign-in, loading) | `Box` + `Typography` | An `Empty` with actions |
| `Notice` | A message that cannot be read | `Typography` | Secondary italic text |
| `QuestionButtons` | « Yes » / « No » under the yes/no question of the assistant (D96), `aria-disabled` while the answer waits, then a line to send it again | Outlined `Button` + `Typography` in raw MUI `Box` | Quick replies under a chat message, with a pending and a failed state |
| `AssistantMark` | Mark of an assistant brought into a conversation, right of its name in the room list and the room header (D144) | twake-icons `Assistant` in a raw MUI `Box` with `role="img"` | A small icon beside a title, with an accessible name |

twake-mui labels fall back to English in `de`, `es`, `it` (it ships `en`, `fr`,
`ru`, `vi` only).

Used from twake-mui as is in phase 3: `ContactPopover` (person card of a
member, when ToM gives an e-mail), MUI `Autocomplete` (people picker),
`Dialog`, `Tabs`, `RadioGroup`.
| `Arriving` (with `motion.ts`) | What shows up now and then arrives instead of popping in (DECISION.md D34): side pane, incoming call, consent bar, reply banner, copy tick | Raw MUI `Box` + `keyframes` | Motion tokens (easings, durations) and an entrance helper |
| `icons.tsx` | Material icons twake-icons lacks: video camera, plus in a circle, smiley, speech bubble, ticks, crossed-out speaker, chevron | Hand-written `svg` paths | These icons in twake-icons |
| `wallpaper.ts` | Background of a conversation: the gradients of the Figma mockups, light and dark (`public/images/chat-bg-*.jpg`) | A style object spread in `sx` | A `background.wallpaper` in both schemes, and the gradients as assets |
| `Switch` (override in `src/app/theme.ts`) | A slim switch, 36 × 20, in line with the radios; twake-mui draws a 44 × 28 pill that starts left of them | A `MuiSwitch` size override in the app theme, to become a `ds/Switch` wrapper | A `size` on `Switch`, aligned in a `FormControlLabel` |


## Figma map

`src/ds/figma-map.json` ties each folder of `src/ds/` to its component in the
Figma libraries, so that nobody, human or model, has to find it again by eye.
A test fails when a folder has no entry.

| `status` | Meaning |
|---|---|
| `todo` | Not looked up yet |
| `mapped` | `figma` gives `library`, `key` (the `componentKey` or `componentSetKey`, stable across files, unlike a node id) and `name`; `note` says where the code differs |
| `no-figma` | No component in the libraries; `note` says why |

The reference is the library **Library Twake** (file `6Sf5ux54xWxOjwN3j7gL78`,
node `11159:41665`, Clément, 2026-10-16), the one twake-mui follows: map to
its components, not to those of Twake [Matrix] or Design system 1.0, which
the mockups also use. It has one page per component (« ❖ Button »,
« ❖ App bar »…). To map one: read the header comment of the folder, which
says what it is; `search_design_system` on the file, limited to the key of
Library Twake, returns the candidates with their keys; when several match,
`get_screenshot` of each settles it.

Beyond one page per component, the section « 03 --- PATTERNS --- » holds
assembled ones: « ❖ Chat / Chat message » (the rows of the room list),
« ❖ Chat / Contact list », « ❖ Chat / File type list » (files, links,
media), « ❖ Chat / List table », « ❖ Attachment », « ❖ Editable avatar »
and the Email ones. The bubble, the composer, reactions, polls, threads,
calls and the assistant are drawn nowhere in the library yet.

The rows of components shared by other apps belong in twake-ui in the end,
with the components themselves.
