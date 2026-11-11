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

The app is already modern. The scan finds 3 issues, all one rule.

### Fixed (D661)

| Guide | Where | Problem |
| --- | --- | --- |
| `ime-safe-enter-submit` | `ui/AddAccountDialog.tsx:114`, `:196`, `ui/StatusDialog.tsx:117` | `onKeyDown` sends on `Enter` without `event.nativeEvent.isComposing`: with a Japanese, Chinese or Korean IME, the key that confirms a character sends the form. The composer is fine (`ds/Composer/Composer.tsx` and `MarkdownField.tsx` already check `isComposing`). |

Fixed by `ui/isSubmitEnter.ts` (not composing, and not `keyCode` 229, which is what Safari reports on the confirming key). A rescan of the three files finds nothing.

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
