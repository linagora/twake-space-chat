# Accessibility statement — Twake Chat

Draft, 2026-10-05. Reference: RGAA 4.1 (WCAG 2.1 level AA). This statement
says what is checked, how, and what is not yet. It is not an audit: an
audit by an independent auditor gives the compliance rate the law asks for.

## State

**Not audited.** The checks below run on every change; no rate is claimed.

## How it is checked

- **axe-core** runs at the end of every end-to-end test (`e2e/tests/a11y.ts`),
  WCAG 2.1 A and AA rules, and the AA rules of WCAG 2.2 (a target of 24 px
  at least): zero violation required.
- A spec walks every screen in the light and the dark theme with axe:
  sign-in, room list, a room with its details, a thread, a person's profile,
  the activity view, the dialogs of settings, notifications, creation and
  security (`e2e/tests/a11y.e2e.ts`).
- A keyboard-only spec reaches a room, reads its messages, reacts, crosses
  the regions and writes, and checks that the tooltip of an icon button
  shows on focus and closes on Escape (`e2e/tests/keyboard.e2e.ts`).
- A layout spec at 320 px and 640 px (200 % zoom of 1280 px) checks that
  nothing scrolls horizontally (`e2e/tests/responsive.e2e.ts`).

## What the app does

- Colours are the brand colours of twake-mui, as they are: their contrast is
  not checked by axe (DECISION.md D245, reverses D23).
- Landmarks: the app bar is the one banner; the rail (« Sections »), the
  list (« Conversations »), the conversation and the details are named
  regions. F6 and Shift+F6 move between them in that order, skipping the
  hidden ones (on a phone, the rail shows with the list only). A button of
  the frame without an action is disabled, not hidden
  (`e2e/tests/app-frame.e2e.ts`).
- The first tab stop of the framed screen is a link, shown on focus, that
  skips the room list to the messages (WCAG 2.4.1).
- The conversation is one tab stop; the arrows, Home and End move from
  message to message; the actions of a message are one stop, arrows inside.
- Opening a view moves the focus to its title; the tab title names the view (a room, Activity, a section of the settings, Create).
  A conversation or a thread window opened with a mouse puts it in its
  message field instead, as Slack does; opened with the keyboard, or on a
  touch screen, it stays on the title. A room picked in Spotchat (Ctrl+K)
  is one to write in: its message field takes the focus, from the keyboard
  too (DECISION.md D509).
- A new message of someone else is announced in a hidden status (« bob:
  hello »); the timeline (`role="log"`) is silent, so that a page of older
  messages is not read whole. « is typing », « Link copied », the count of
  a search and a file going out are polite statuses (`ds/LiveStatus`); so
  is what a search or a filter finds: « 3 conversations found » in the room
  list, « 2 people found » in Contacts, the items shown or « Nothing
  matches » in Activity (said only once a search or a chip is set);
  errors use `role="alert"`, and the error of a field is linked to it.
- Every control reached by the keyboard shows a ring of 2 px in the primary
  colour (`focusVisible` of the theme); a button that waits keeps the focus
  (`aria-disabled`, not `disabled`). The edge of a text field is at 3:1.
- A toggle keeps its name and says its state (`aria-pressed`): Microphone,
  Camera. A choice in a menu says it is checked (`menuitemradio`).
- On a phone, the one pane shown is the main landmark.
- « Reduce motion » removes transitions and animations.
- Every icon button is named, and shows its name in a tooltip on hover and
  on keyboard focus; the tooltip stays while the pointer is over it and
  closes on Escape (WCAG 1.4.13). A button drawn as an icon is
  `ds/IconAction`, never an `IconButton` with a native `title`.
- Escape closes one thing a press, the innermost first (`ds/escapeKey.ts`):
  a list of suggestions, a correction, a picker, a menu, a dialog, the
  selection of messages, the side pane floating over the conversation, then
  the thread the focus is in, which folds to its window without closing
  (D762); the focus goes to the message field of the room, or stays on the
  folded window.
- A message is read aloud with its author, its text (or file name, or
  notice), time, read state and, for a reply, the message it answers.
- The « … » menu is named and opens on its first action; the emoji picker
  opens in its search field. Initials of avatars are hidden from screen
  readers.
- Closing a thread window puts the focus back on the thread root in the
  conversation; deleting a message puts it on the next one (else the previous).
- Dialogs keep the focus inside and give it back on closing (MUI). A file
  waiting in the composer is a tile, not a dialog: taking it out with its
  cross puts the focus back in the message field.
- The row of tools under the composer text: « Aa » and the Scribe are icon
  buttons with `aria-expanded` (and `aria-controls` while open); what they
  unfold is a `toolbar` « Formatting » (one tab stop, arrows move) and a
  `group` « Scribe options ». Only one is open at a time. They keep the focus
  and the selection of the text while pressed. The row scrolls sideways when
  narrow, so every tool stays reachable.
- The classic composer (D681, a choice of Settings › Appearance) keeps the
  `toolbar` « Formatting » over the text, one tab stop with the arrows, and the
  Scribe chip at its left (`aria-expanded`, `aria-controls` while open); its
  formats fold away, `inert`, while the Scribe is open. On a phone the Scribe
  is an icon beside the text. Send and the microphone are one round button,
  named by what it does.
- In the people picker, the cross of a picked person is named « Remove <name> »; picking or removing a person puts the focus back in the search field.
- Seven languages; the page language follows the browser.

## Known gaps

- The checks a person must make with a screen reader are listed in
  `docs/accessibility-manual-checks.md`.

- No audit with screen readers (NVDA, JAWS, VoiceOver, TalkBack) yet: axe
  checks what a machine can, about a third of RGAA criteria.
- Messages in other formats (HTML of other clients) are sanitised but not
  checked for their own structure.
- Images sent without a text: their alternative is the file name.
- Calls are not built yet (phase 7).
- The emoji picker has 64 emojis, without search.
- Scanning a QR code needs a camera and sight: the emojis and the code shown
  by this device remain, one click away, for everyone else.

## Contact

Report a barrier to the Twake team (address to give with the deployment).
The service then answers within the time the law sets, or the user may go to
the Défenseur des droits.
- A save button is never disabled for a missing field: it stays enabled, says
  what is missing under the field (`helperText`, « Give it a name. ») and
  focuses it (edit page of a room, Create form). The name of a person has
  `autoComplete="name"`; a radio group is named by its own label, not by the page.
