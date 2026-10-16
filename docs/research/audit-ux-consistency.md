# UX consistency audit — Twake Chat (React)

Date: 2026-10-16. Read-only, static analysis of `main` at `0a72208` (plus the uncommitted RequestCard/Timeline edits of another session, untouched). Paths are relative to `src/` unless they start with `e2e/`.
Dev server on `http://localhost:3200` answers 200, but nothing was checked in a browser (that needs a session). The widths below are computed from the code, not measured. Guesses are marked **(guess)**.

Decisions read: D3, D103, D119, D161, D173, D188, D189, D192 (`DECISION.md:51, 2191, 2528, 3193, 3336, 3676, 3706, 3755`).
- D103/D192: room info opens **beside** the conversation in a **360 px** pane, standalone and embedded. Below 769 px it shows alone.
- D3/D173: a thread is a **floating window**, never a side panel. This was confirmed on 2026-10-13 and closes issue #248, so it conflicts with the designer brief that every right-side view is a column.

---

## 1. jscpd

`npx jscpd src --min-tokens 50 --ignore "**/*.spec.*"` ran without problems: 465 files, **30 clones, 341 lines (0.52 %)**. Duplication is low overall. The UI-relevant clones:

| # | Clone A | Clone B | What is duplicated | Shared fix |
|---|---|---|---|---|
| 1 | ui/ContactsScreen.tsx:102-110 | ui/CreatePage.tsx:74-82, ui/RoomList.tsx:232-238 | `startDirectChat` mutation + navigate (3 copies) | one `useOpenDirectChat()` hook |
| 2 | ui/CreateGroupPeople.tsx:54-65 | ui/CreatePage.tsx:105-116 | search field header of the Create flow | shared header/search block |
| 3 | ui/InfoPanel.tsx:171-180, 182-191, 539-551, 570-579 | ui/RoomHeaderMenu.tsx:167-176, 142-150, 341-353, 258-267 | invite assistant, set notification level, report/leave items: the « More » tile menu and the header « … » menu are two implementations of the same room menu | one `useRoomActions(roomId)` + one menu component |
| 4 | ui/RoomRowMenu.tsx:161-182 | ui/RoomSelectionBar.tsx:155-176 | leave confirm + `Snackbar/Alert chat.actionFailed` | shared failure toast |
| 5 | ui/RoomGifsSection.tsx:28-37, 54-71 | ui/RoomPublicPageSection.tsx:21-30, 51-68; ui/RoomSuggestionsSection.tsx:56-66 | the same switch section, built 3 times with a raw `Switch` | `ds/ToggleRow` (used only by CreateRoomScreen today) |
| 6 | ds/MessageBubble/MessageBubble.tsx:367-381 | ds/RoomRow/RoomRow.tsx:322-341 | selection check circle drawn by hand | `ds/CheckCircle` |
| 7 | ui/MessageDialogs.tsx:116-127 (and 99-106 ≈ 185-192) | ui/ReasonDialog.tsx:46-57 | reason/report dialog body | reuse `ReasonDialog` |
| 8 | ui/PinnedBar.tsx:22-28, 93-101 | ui/PinnedMessages.tsx:28-33, 52-60 | pinned message line | shared pinned row |
| 9 | ui/AddMembersDialog.tsx:246-257 | ui/EditRoomDialog.tsx:142-153 | dialog actions/error block | `FlatDialog` for both (see §5) |
| 10 | ui/AssistantConsentBanners.tsx:26-41 | ui/AssistantRequestCard.tsx:26-37 | consent card body | — |
| 11 | ds/InviteRow/InviteRow.tsx:92-103 | ds/LinkRow/LinkRow.tsx:120-131 | row text styles | — |
| 12 | ui/ImageAlbum.tsx:64-74 | ui/MessageItem.tsx:639-649 | image open handler | — |
| 13 | ds/AttachmentDialog:141-153, 173-181 | ds/Composer/Composer.tsx:453-465, 561-574 | caption field | — |

The other 14 clones are in adapters or test fakes (MatrixMessageSender, MatrixRoomManagement, TomContactsVisibility/TomUserSettings, useMyBot, assistant use case) and do not affect what users see.

---

## 2. Rows: who uses a shared ds row and who draws their own

All raw list primitives come from `@linagora/twake-mui`, which re-exports MUI. Only `ds/wallpaper.ts` imports `@mui/material` directly. Every `ListItem*` row in `ui/` bypasses ds.

| Screen | file:line | Row used | Avatar | Height / padding | Shared ds row? |
|---|---|---|---|---|---|
| RoomList (rooms) | ui/RoomList.tsx:305-331 | `ds/RoomRow` | 32 (child 20, dense 24, assistant 40) — ds/RoomRow.tsx:121 | minHeight 48 / 36, py 0.5 — RoomRow.tsx:286-287 | yes |
| RoomList (contact search results) | ui/RoomList.tsx:546-558 | `ds/RoomRow` | 32 | 48 | yes |
| QuickSwitcher | ui/QuickSwitcher.tsx:192, 213, 228 | `ds/RoomRow` | 32 | 48 | yes |
| InvitesSection | ui/InvitesSection.tsx:49 | `ds/InviteRow` | 32, though the header comment says « 40 px » (stale) — InviteRow.tsx:2, 46 | minHeight **56**, py 1 — InviteRow.tsx:41-42 | yes, but 56 ≠ 48 |
| ContactsScreen | ui/ContactsScreen.tsx:53-63 (`ContactRow`) | raw `ListItem/ListItemButton/ListItemAvatar/ListItemText` | **40** | MUI default (two lines) | **no** |
| CreatePage (contacts A–Z) | ui/CreatePage.tsx:158-170 | raw `List dense` + ListItemButton | **40** | MUI dense | **no** |
| CreatePage (group/feed/space… entries) | ui/CreatePage.tsx:124-132 | raw ListItemButton + icon 20 | — | MUI | no |
| CreateGroupPeople | ui/CreateGroupPeople.tsx:84-98 | raw ListItemButton + `ds/CheckCircle` | **40** | MUI dense | **no** |
| AddMembersDialog | ui/AddMembersDialog.tsx:192-216 | raw ListItem + MUI `Checkbox` + divider | **48** | py 1 | **no** (and a different checkbox from CreateGroupPeople) |
| PeoplePicker | ui/PeoplePicker.tsx:89-94 | Autocomplete `<li>` | **28** | MUI option | **no** |
| RoomMembers | ui/RoomMembers.tsx:162-181, 236-239, 291-294 | raw ListItem/ListItemButton + Stack | **48** | gap 2 | **no** |
| ActivityScreen | ui/ActivityScreen.tsx:178, 226-237 | `ds/HoverActionItem` + raw ListItemButton + `ds/ActivityItem` | 40 | — | partial |
| SpaceChannels (space info) | ui/SpaceChannels.tsx:60-75 | raw `ListItem` + text + « Open » button, **no avatar** | none | MUI dense | **no**; the same channels are RoomRow depth 1 in RoomList |
| SharedContent links | ui/SharedContent.tsx:72 | `ds/LinkRow` | site picture | py 1.5 | yes |
| SharedContent files | ui/SharedContent.tsx:167-181 | raw ListItemButton + icon 16 | — | MUI | no |
| PinnedMessages / RoomSearch / MessageDialogs | ui/PinnedMessages.tsx:39-40, ui/RoomSearch.tsx:220-221, ui/MessageDialogs.tsx:209, 251, 293 | raw ListItemButton | — | MUI | no (message rows, acceptable) |
| VoiceRooms | ui/VoiceRooms.tsx:104-108 | participant avatars 20 | 20 | — | n/a |
| Settings list | ds/SettingsList (used by ui/SettingsScreen) | ds | 56 high | — | yes |

**Unused ds rows:** `ds/FollowRow` has no caller anywhere in `src`. `ds/ToggleRow` has a single caller (ui/CreateRoomScreen).

**Headline:** a person is drawn at **28, 32, 40 or 48 px**, and a row is **48 or 56 px high or uses the MUI default**, depending on the screen. The same contact looks different in the room list search (RoomRow, 32 px) and on the Contacts screen (raw MUI row, 40 px). Rooms are always RoomRow (good). People rows have no shared component at all.

---

## 3. Avatars

| Component | Role | Callers |
|---|---|---|
| `ui/PersonAvatar.tsx` | **canonical**: resolves mxc → URL and picks the assistant icon | everywhere in ui/ |
| `ds/NameAvatar` | initials + colour, used by PersonAvatar | direct: ds/RoomRow.tsx:346 (fallback without picture), ds/MessageBubble.tsx:414 (fallback), ds/InviteRow.tsx:46, ui/CreateRoomScreen.tsx:257, ui/EditRoomDialog.tsx:96 |
| `ds/AssistantAvatar` | assistant icon | only through PersonAvatar |
| twake-mui `Avatar` | raw | only inside NameAvatar.tsx:26 and AssistantAvatar.tsx:11 |

The avatar component is consistent. Direct `NameAvatar` calls in CreateRoomScreen and EditRoomDialog show a local preview file, which is legitimate. **InviteRow** never shows the room picture or the assistant icon, because it takes no `src`. The real inconsistency is the **sizes** (§2). Hero sizes also differ: 112 (InfoPanel.tsx:305, ProfilePanel.tsx:218), 96 (CreateRoomScreen.tsx:259, EditRoomDialog.tsx:98) and 80 (SpaceLanding.tsx:50).

---

## 4. Panel chrome

| View | Header | Hero | Container |
|---|---|---|---|
| InfoPanel | `PaneHeader` (InfoPanel.tsx:212). Standalone: back arrow + title. Embedded (`isSide`): cross, title hidden | **inline**: `DetailHero` + Stack + PersonAvatar 112 + Typography (InfoPanel.tsx:299-325) | `DetailPage isInScroller` (sticky header, arrival animation) — :260, :298 |
| ProfilePanel | `PaneHeader` (ProfilePanel.tsx:202), always back arrow labelled « Close » | **`PanelHero`** (ProfilePanel.tsx:212), no grey hero background | plain `Stack` (:201): **no sticky header, no arrival animation, no DetailPage** |
| RoomMembers / SharedContent / PinnedMessages / RoomSearch / RoomSettings / SpaceChannels | none (tabs/sections inside InfoPanel, InfoPanel.tsx:377, 456-503) | — | InfoPanel |
| ThreadPanel | `PaneHeader` inside `FloatingWindow` (ThreadPanel.tsx:158-163) | — | FloatingWindow |
| Settings sub-page | `PaneHeader` + `BackToList` (SettingsScreen.tsx:281-287) | — | Stack with padding 2, **not DetailPage** |
| CreateRoomScreen | `PaneHeader` in `DetailPage` (CreateRoomScreen.tsx:199-202) | NameAvatar 96 | DetailPage |
| ContactsScreen / ActivityScreen / ChatPane | `PaneHeader` (:159 / :108 / :434) | — | — |

All headers use `PaneHeader`. **InfoPanel and ProfilePanel follow the same D188 « Contact info » template but use two hero implementations** (`DetailHero` + inline vs `PanelHero`) and two containers. They end up with different backgrounds (grey vs paper), stickiness and motion. `ds/DetailPage.tsx:1-2` still says « a page that takes the place of the conversation », which has been stale since D192.

---

## 5. Families

| Family | Members | Finding |
|---|---|---|
| Dialogs | `ds/FlatDialog` (12 px corners, flat fields): ui/CreateRoomScreen, AddMembersDialog, PollDialog, ds/GifPicker, ds/Composer/LinkDialog. Raw `Dialog`: ui/ConfirmDialog.tsx:36, ReasonDialog.tsx:35, EditRoomDialog.tsx:86, MessageDialogs.tsx:105/191/246/283, StatusDialog.tsx:55, AssistantPrivacyDialog.tsx:48, DeviceVerificationDialog.tsx:85, VerifyDeviceDialog.tsx:59, SecuritySettings.tsx:489, useMessageActions.tsx:524, calls/CallEntry.tsx:191 | **Two dialog looks.** ConfirmDialog (12 callers) and ReasonDialog (5 callers) are raw. From the room info, « Add members » is a FlatDialog while « Edit » (EditRoomDialog) is raw. |
| States | `CenteredState` (App, InfoPanel, ContactsScreen, RoomsScreen, LoginScreen), `EmptyState` (ChatPane only), `EmptyConversation` (ChatPane, AssistantOnboarding), `Notice` (MessageItem only), `Loading` (4 callers) | Coherent enough. EmptyState and Notice each have one caller. |
| Selection bars | `ds/SelectionBar` ← ui/MessageSelectionBar only. ui/RoomSelectionBar.tsx:85 draws its own `Stack` | **Room selection does not use SelectionBar**, so it looks different from message selection. |
| Menus | `ds/MenuAction` ← RoomHeaderMenu only. `MessageToolbarMenu` (ds/MessageToolbar) ← message menu + ui/RoomRowMenu. Raw `Menu/MenuItem` in ui/InfoPanel, ProfilePanel, RoomMembers, RoomHeaderMenu, PinnedBar, AppFrame, AppearanceSettings, CreateRoomScreen, RoomSearch | **Three menu primitives.** The room « … » menu (RoomHeaderMenu) and the room info « More » menu (InfoPanel) duplicate items (jscpd #3). |
| Toggles | `ds/ToggleRow` (CreateRoomScreen only) vs raw `Switch` in RoomGifsSection, RoomPublicPageSection, RoomSuggestionsSection | The room settings rebuild ToggleRow three times. |

---

## 6. Right panel: layout and widths (most important)

### Width constants (all literals, nothing shared)

| Value | Where | What |
|---|---|---|
| **384** | ds/ChatShell/ChatShell.tsx:230 | master column (room list / Contacts / Activity / Create / Settings list) |
| **360** | ds/ChatShell/ChatShell.tsx:307 | `end` pane: room info, profile |
| **420** (open) / **320** (folded) | ds/FloatingWindow/FloatingWindow.tsx:50 / :45 | thread window, `position: fixed; right 16; bottom 16` |
| **380** | ds/CallLayout/CallLayout.tsx:64 | conversation column beside a call |
| 769 | twake-mui `makeTheme.js:16` (`md`) | the **only** layout breakpoint (`down('md')` / `up('md')`), used by ChatShell:91-96, FloatingWindow:28, CallLayout:31-32, useSidePaneLevel, BackToList, SettingsScreen:75 |
| gaps | ChatShell.tsx:207 | standalone ≥ md: gap 8, pr 8, pb 8; embedded: 0, and the side pane gets mr 16 / mb 16 (:313-319) |

The right pane (360) and the list (384) differ by 24 px, while the reference mockup has them about equal. None of the four widths is a shared token.

### Per view

| View | Mount point | Desktop (≥ 1200) | 769–1199 | < 769 | Replaces conversation / full viewport on desktop? |
|---|---|---|---|---|---|
| Room info (incl. Members/Media/Links/Files tabs, pinned, search, settings rows) | `end` of ChatShell, ui/RoomsScreen.tsx:176-187, 256-258 | 360 fixed column | 360 fixed, list 384 fixed, **conversation squeezed** (see below) | full width, alone (`narrowPane='end'`, ChatShell.tsx:99-104) | **No** |
| Profile `?user=` | `end`, RoomsScreen.tsx:239-255 (wins over info) | 360 | 360, same squeeze | full width alone | **No** |
| Thread `?thread=` | ui/RoomsScreen.tsx:446-471 → ThreadPanel → FloatingWindow | **420 floating overlay**, bottom-right, height `min(640, 100dvh-180)`. **Covers the 360 info pane** when both are open (both sit on the right edge) | same | `inset: 0`, full screen | Not a column (D3/D173 by decision). It overlays and does not replace. |
| Embedded room `/embed/rooms/:id` | RoomsScreen.tsx:404-412, `ChatShell` without `start` | conversation + 360 pane (mr 16) | 769 px: conversation ≈ 393 px | info alone | No |
| Call | ChatPane.tsx:648 CallLayout | call fills the width, conversation 380, list folded by default (RoomsScreen.tsx:131-132), info 360 still allowed | same | call alone when embedded | No |
| Space landing | ChatPane.tsx:757 (inside `main`) | conversation column | — | — | n/a (it is the detail) |
| Settings sub-page `/settings/:section` | `main` of FramedShell, SettingsScreen.tsx:278-295 | fills the whole conversation column, **no maxWidth** (content stretches to ~1500 px at 1920, **guess**) | — | alone | Replaces the detail by design. No right panel. |
| Create `/new` | `start` = CreatePage, `main` = placeholder (RoomsScreen.tsx:324-334) | list column | — | — | No |
| Create `/new/:kind` | `main` = DetailPage (CreateRoomScreen.tsx:465-470) | conversation column, no maxWidth | — | — | No |
| Create embedded `/embed/new/:kind` | `ChatShell` with `main` only (CreateRoomScreen.tsx:463) | **whole frame** | whole frame | whole frame | Yes, by design: in the embed the form is the only view. |
| Contacts `/contacts` | `start` = list, `main` = « pick » placeholder (ContactsScreen.tsx:150-267) | no contact detail. A click opens the direct room. | — | — | No detail view exists |
| Activity `/activity` | `start` (RoomsScreen.tsx:305-316) | list column | — | — | No |

**No right-side view takes the whole viewport on desktop.** Room info and profile are always the fixed 360 `end` column.

### Real problem: no intermediate breakpoint (standalone)

At ≥ 769 px the three columns are laid out together with fixed widths. `main` is `flex: 1; minWidth: 0` (ChatShell.tsx:279-280), and only the conversation shrinks. Computed width of the conversation with the info pane open:

| Viewport | Conversation width (standalone) |
|---|---|
| 1920 | ≈ 1152 |
| 1280 | ≈ 512 |
| 1200 | ≈ 432 |
| 1024 | ≈ **256** |
| 900 | ≈ **132** |
| 769 | ≈ **1** |

384 + 360 + 3 × 8 (gap, gap, pr) = 768 px. Nothing folds the list when the info opens: `isStartFolded` only follows calls (RoomsScreen.tsx:127-132). These numbers are computed, not measured. Check them at 900 px on :3200.

This explains « the panel takes the whole screen » on a laptop or tablet: the conversation disappears and leaves the list and the panel. Fix: add an `lg` (1024) or `xl` (1201) rule in ChatShell. Either fold `start` while `end` is shown below it, or show `end` over the conversation as an overlay sheet of the same 360 px. The second option keeps one rule: the panel is always 360.

---

## 7. e2e viewports

- Runner default: **1280 × 720** (e2e runner docs, `viewport … default 1280x720`).
- Explicit sizes: e2e/tests/responsive.e2e.ts:17-21 (320, 640), app-frame.e2e.ts:60/80/94 (1280×480, 1280×720, 360×700), polls.e2e.ts:171/199 (360, 1280), calls.e2e.ts:217-220 (700, 1280). Nothing between 769 and 1279, and **no assertion on the desktop width of the info pane** (chat.e2e.ts:121-122 only checks visibility and the 0.2 s arrival).

Proposed assertion, to add in `e2e/tests/chat.e2e.ts` after the info opens (line ~121):

```ts
for (const width of [1280, 1024]) {
  await browser.setViewport({ width, height: 720 })
  const panel = await screen.getByTestId('info-panel').boundingBox()
  const timeline = await screen.getByTestId('timeline').boundingBox()
  expect(Math.round(panel!.width)).toBe(360)          // fixed column, never full screen
  expect(panel!.x).toBeGreaterThanOrEqual(timeline!.x + timeline!.width) // beside, not over
  expect(timeline!.width).toBeGreaterThanOrEqual(320) // conversation never crushed
}
```

The `end` Box has no testid. The assertion relies on `info-panel` (the DetailPage) filling its pane, which holds in a side pane with `isInScroller`. A `data-testid="side-pane"` on ChatShell.tsx:295 would be sturdier. At 1024 the last line **fails today** (≈ 256), which is the intended guard for §6.

---

## Do first (ranked by visible impact)

1. **Squeezed conversation at 769–1100 px** (ChatShell.tsx:207-325). Add one intermediate rule in `ds/ChatShell`: below `xl` (1201), fold `start` while `end` is shown, or overlay `end` at 360 over `main`. Pin it with the §7 assertion at 1024.
2. **One people row.** Create `ds/PersonRow` (avatar + name + subtitle + optional check / trailing action) on RoomRow's geometry (32 px avatar or one agreed size, 48 px high, same padding and type). Use it in ContactsScreen:53, CreatePage:158, CreateGroupPeople:84, AddMembersDialog:192, RoomMembers:162-294 and PeoplePicker:89. Better still, add a `person` mode to `ds/RoomRow`, since RoomList already draws contacts with it (RoomList.tsx:546).
3. **Shared width tokens.** Export `PANE_WIDTH` (list and right pane equal, about 360, per the mockup) and the thread window width from `ds/ChatShell` (or `ds/motion.ts`-style `ds/layout.ts`). Use them in ChatShell.tsx:230/307, FloatingWindow.tsx:45/50 and CallLayout.tsx:64.
4. **One « Contact info » shell.** Make ProfilePanel use `DetailPage isInScroller` + `DetailHero` like InfoPanel, and merge `PanelHero` with InfoPanel's inline hero (InfoPanel.tsx:299-325) into one `ds/PanelHero`. Same background, sticky header and motion.
5. **One room menu.** Extract the actions shared by RoomHeaderMenu and InfoPanel « More » (jscpd #3) into one hook and one menu. Pick a single menu primitive (`MenuAction` or `MessageToolbarMenu`) for the raw `Menu` users.
6. **One dialog look.** Move ConfirmDialog, ReasonDialog, EditRoomDialog and MessageDialogs onto `ds/FlatDialog`.
7. **Selection.** Make RoomSelectionBar use `ds/SelectionBar`. Make RoomRow.tsx:322-341 and MessageBubble.tsx:367-381 use `ds/CheckCircle`, and use CheckCircle instead of MUI `Checkbox` in AddMembersDialog.
8. **Thread window vs right panel.** This is a product conflict (D3/D173 vs the designer's 3-column brief), not a bug. At minimum, avoid the overlap with an open info pane, for example by offsetting `right` by 360 + 16 when `end` is shown. Otherwise reopen D173 with the designers.
9. **Small cleanups.** Use `ds/ToggleRow` in the three room settings sections. Show SpaceChannels as RoomRow depth 1. Delete the unused `ds/FollowRow`. Fix the stale comments in InviteRow.tsx:2 (40 px) and DetailPage.tsx:1-2. Align InviteRow to 48 px. Add a `maxWidth` to Settings and Create forms in `main`.
