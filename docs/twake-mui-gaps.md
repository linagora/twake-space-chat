# twake-mui gaps

Components built in `src/ds/` because twake-mui has none. Each is meant to move
to twake-ui or disappear (twake-react-app section 5).

| Component | Usage | Used meanwhile | What twake-ui would need |
|---|---|---|---|
| `ThreePane` | List, main area and side panel of the chat screen | Raw MUI `Box` | A layout with a navigation column, a main area and an optional side panel |
| `MessageBubble` | A message of the timeline | Raw MUI `Box` | A chat bubble with author, time and status |
| `ThreadCard` | Card of a thread under its root message (Discord style) | `ButtonBase` | A thread preview card |
| `Composer` | Message input with attachment and send | `InputBase` + `IconButton` | A chat composer |

twake-mui labels fall back to English in `de`, `es`, `it` (it ships `en`, `fr`,
`ru`, `vi` only).
