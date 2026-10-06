# twake-mui gaps

Components built in `src/ds/` because twake-mui has none. Each is meant to move
to twake-ui or disappear (twake-react-app section 5).

| Component | Usage | Used meanwhile | What twake-ui would need |
|---|---|---|---|
| `ChatShell` | Frame of the chat screen: grey background, white rounded panes | Raw MUI `Box` | A layout with a navigation pane, a main area and an optional side pane |
| `Stack` | Flex layout with theme spacing, so that screens need no `sx` | Raw MUI `Box` | A `Stack` that takes spacing props (MUI's needs `sx` for padding) |
| `PaneHeader` | Avatar, title, subtitle and actions of a pane | `Box` + `Typography` | A pane header |
| `RoomRow` | A conversation in the list, with its unread badge | `ListItemButton` | A list row with a counter badge |
| `SectionTitle` | Light title of a group of a list | `Typography` | A `ListSubheader` without its band |
| `MessageBubble` | A message, grouped by author | Raw MUI `Box` | A chat bubble with author, time and status |
| `ImagePreview` | An image in a message, its place kept while it loads | `ButtonBase` + `Skeleton` | An image attachment preview |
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
| `TypingIndicator` | « Pierre is typing… » on a line kept even when empty | `Typography` | A typing indicator |
| `BotBadge` | « Bot » beside the name of an author or a profile that is a bot | Raw MUI `Box` | A small tag / label |
| `MessageToolbar` | Actions floating over a message (quick reactions, reply, edit, delete) | `Paper` + `IconButton` | A message action bar |
| `ReactionChips` | Reactions under a message, one chip per emoji, own ones highlighted | `Chip` | A reaction list |
| `ThreadCard` | Card of a thread under its root message (Discord style) | `ButtonBase` | A thread preview card |
| `Timeline` | Scrolling list of messages that knows when the reader is at the bottom | Raw MUI `Box` | A chat log |
| `Composer` | Message input with attachment, send, reply/edit banner and « @ » / « / » completion (people, bot commands; ARIA combobox) | `InputBase` + `IconButton` + `Paper` | A chat composer with mentions |
| `PanelTile` | Square action of the info panel, icon above label | `ButtonBase` | A tile button |
| `PanelCard` | Block of the info panel, title above content | Raw MUI `Box` | An info card |
| `CenteredState` | A message centred in its area (sign-in, loading) | `Box` + `Typography` | An `Empty` with actions |
| `Notice` | A message that cannot be read | `Typography` | Secondary italic text |

twake-mui labels fall back to English in `de`, `es`, `it` (it ships `en`, `fr`,
`ru`, `vi` only).

Used from twake-mui as is in phase 3: `ContactPopover` (person card of a
member, when ToM gives an e-mail), MUI `Autocomplete` (people picker),
`Dialog`, `Tabs`, `RadioGroup`.
