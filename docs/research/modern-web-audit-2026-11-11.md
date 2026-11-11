# Modern web platform audit, 2026-11-11

Source: [GoogleChrome/modern-web-guidance](https://github.com/GoogleChrome/modern-web-guidance)
(skill version `2026_11_09-5bcc021b`, installed in `.claude/skills/modern-web-guidance/`).
Scope: `src/` (680 production files, specs excluded). Two passes:

1. `npx -y modern-web-guidance@latest legacy-scan src --json` (35 deterministic
   rules, about 20% of the guide catalog).
2. A pattern census of the web platform features the guides cover (counts in
   the table below), to see where the app already uses the platform and where
   it could.

## Result

The app is already modern. The scan (run again on `origin/main`) found 3 issues, all one rule. A manual inventory of every `key === 'Enter'` found five more places with the same defect, which the scan skips (it keeps text-submit handlers only).

### Fixed (D661)

| Where | Problem |
| --- | --- |
| `ui/AddAccountDialog.tsx` (server and password fields), `ui/StatusDialog.tsx` | The scan's 3 hits: `Enter` sends without `isComposing`. |
| `ds/Composer/Composer.tsx` (`handleKey`, code card) | Checked `isComposing` only: the Safari confirming key (`isComposing` false, `keyCode` 229) still sent the message. |
| `ds/Composer/useSuggestions.ts` | Same, in the list of suggestions. |
| `ui/QuickSwitcher.tsx`, `ui/PublicRoomsDialog.tsx` | No check at all: the key that confirms a character opened or joined the chosen result. |

With a Japanese, Chinese or Korean IME, the key that confirms a candidate sent the form or opened a result. `ds/imeEnter.ts` (`isImeEnter`, `isSubmitEnter`) now decides in one place: not while `isComposing`, and not on `keyCode` 229, trusted only with `key === 'Enter'` (Android virtual keyboards report 229 for other keys). Rule in `AGENTS.md`: never a bare `event.key === 'Enter'`.

### Already on the platform (nothing to do)

`content-visibility` (RoomRow, MessageBubble, EmojiPicker), `dvh` units,
`:has()`, `color-mix`, `text-wrap`, `scrollbar-*`, `env(safe-area-inset-*)`,
`prefers-reduced-motion`, `inert`, `IntersectionObserver` / `ResizeObserver`,
`requestIdleCallback`, `loading="lazy"` + `decoding`, `AbortSignal.timeout`,
`structuredClone`, Web Locks, `BroadcastChannel`, Document Picture-in-Picture,
`navigator.share`, `navigator.clipboard`, `Intl.*`. No `execCommand`, no
`keyCode`, no `100vh`, no date library, no polyfill, no `JSON.parse(JSON.stringify())`.
The only sanitizer is DOMPurify (`ds/RichText/sanitizeMessageHtml.ts`).

### Candidates, not defects

Check the matching guide (`search`, then `retrieve`) before touching these;
each has a cost and is a choice, not a bug.

| Feature | Today | Note |
| --- | --- | --- |
| Native sanitizer (`setHTML`, Sanitizer API) | DOMPurify | Keep DOMPurify until the guide's browser baseline fits the supported browsers. |
| `@container` queries | 12 files with `@media` | Components inside the 360 px info pane or a floating window depend on their box, not the viewport: container queries fit there. Do it when touching such a component. |
| Anchor positioning, `popover` attribute | MUI Popover / Menu / Popper from twake-mui | Do not override twake-mui (AGENTS.md, "Modern web platform"). Only for a component twake-mui does not provide. |
| `scheduler.yield()` | none | For long handlers on the main thread (timeline build, search index). Measure first (`docs/research/perf-audit-2026-10-30.md`). |
| `field-sizing: content` | none | Not checked how the composer sizes itself; read it before replacing. |
| View Transitions | none | Only if a design asks for a transition between views. |

## How to use it from now on

Rule added to `AGENTS.md` ("Modern web platform"): search the guides before
writing HTML, CSS or browser-side JS. Re-run `legacy-scan` on the changed files
before a PR, not on the whole tree.
