# Manual accessibility checks — Twake Chat

What axe cannot judge (`docs/accessibility.md` lists what it checks on every
e2e test). Run these with a screen reader before claiming conformance:
VoiceOver + Safari (macOS, iOS), NVDA + Firefox (Windows), TalkBack (Android).
Each line names the RGAA 4.1 criterion and where to look.

## Images and colours

- [ ] 1.2 / 1.3 — An image sent without a text: its alternative is the file
      name. Is it enough? (`MessageItem`, `ImagePreview`)
- [ ] 3.1 — Nothing is said by colour alone: unread (dot + bold), mention
      (« @ »), muted (crossed speaker), selected row (bar), read ticks (shape).
- [ ] 3.3 — Contrast of states and edges in both themes, by eye with a
      picker: focus ring, field edges, selected bar, active tile.

## Structure and landmarks

- [ ] 9.1 — One `h1` per screen, headings in order, on a large screen and
      on a phone (list, room, info, thread, profile, settings).
- [ ] 12.6 — Landmarks: banner, rail, list, main, side pane; on a phone the
      pane shown is `main`. F6 / Shift+F6 cycle them.
- [ ] 12.7 — A way to skip to the conversation (F6 from anywhere).

## Keyboard and focus

- [ ] 7.3 / 12.8 — Every action reachable without a mouse, in a sensible
      order: room list, sections that fold, thread rows, message toolbar,
      « Start a thread », composer, emoji picker, call controls.
- [ ] 10.7 — The focus ring is visible on every control, in both themes.
- [ ] 12.11 — No keyboard trap (dialogs give the focus back on closing).
- [ ] 13.x — A tooltip shows on focus, closes on Escape, stays under the
      pointer.

## Screen reader

- [ ] 7.1 — Each control says its name, role and state: section toggles
      (expanded), order menu (checked), call controls (pressed), notification
      level (checked), tabs Media / Links / Files (selected, controls panel).
- [ ] 7.5 — Statuses heard without moving the focus: a new message
      (« bob: hello »), « Link copied », search result count, file sending,
      empty list, typing.
- [ ] Loading older messages is silent (no 30 messages read at once).
- [ ] Mentions (« @ ») and commands (« / ») in the composer: the list of
      suggestions and the active one are announced.
- [ ] Unread badges are read with their meaning (« 3 unread messages »).

## Forms

- [ ] 11.1 / 11.2 — Every field has a visible label (create room, recovery
      key, search, composer).
- [ ] 11.5 — « Who can post » is a group with its legend.
- [ ] 11.10 — An error is said and linked to its field (recovery key).

## Display

- [ ] 10.4 — Text at 200 % zoom: nothing clipped.
- [ ] 10.11 — Width of 320 px: no horizontal scroll (also an e2e test).
- [ ] 10.12 — Text spacing (line 1.5, paragraphs 2, letters 0.12, words
      0.16): nothing cut, rail labels wrap.
- [ ] 13.8 — « Reduce motion »: no animation.

## Time and media

- [ ] 13.1 — A notice stays 10 s, pauses under the pointer, closes by its
      button.
- [ ] 4.x — Calls: captions shown when Meet sends them; the speaker is said
      otherwise than by an outline.
