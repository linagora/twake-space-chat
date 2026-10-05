# Analytics

Every user action is an event of `src/application/analytics/events.ts`
(twake-react-app §12), sent only after consent (DECISION.md D24). Properties
are ids, counts, enums and booleans: never a text, a file name, a search query
or a name.

## Review against the screens (2026-10-05)

| Screen | Actions tracked |
|---|---|
| Sign-in, session | consent given; device unlocked, verification, recovery, identity reset, devices |
| Room list | room opened, more rooms, filter used, mark read / unread, create room / direct chat, invitation answered, settings menu, theme, Twake Space link |
| Conversation | message sent / edited / deleted / retried / discarded, reaction, link copied, attachment sent / opened, older messages, info panel toggled, thread opened, profile opened |
| Thread | reply sent, plus the message actions above |
| Info panel | mute and notification level, search, shared tab, members, role, removal, room settings, leave |
| Activity | room opened from it |
| Page views | `$pageview` with the route pattern (`/rooms/:roomId`, `/activity`, `/`), never an id |

Each action that can fail has its `_succeeded` / `_failed` event, with an
error code.

## Not tracked, on purpose

- Reads (lists, messages, members, media): they follow from an action that is
  tracked, or from the sync.
- Typing: not an action of the product, and it would tell when a user writes.
- The automatic unlock after sign-in: the user did nothing.
- A refusal of consent: after a no, nothing leaves the browser.
