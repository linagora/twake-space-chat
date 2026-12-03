// Local design system: the off-screen skipping of long lists (D533). The
// browser neither lays out nor paints what is far from the view, at the
// estimate of its height. An older WebKit puts the remembered size of a
// skipped element back without the page zoom (at 85 %: 56 CSS px seen, 65.9
// once skipped), so a list jumps at every frame; `min-height` does not help.
// Seen in Safari 18.3.1 and in the WebKit 18.2 and 18.4 of Playwright, not in
// its 18.5 and 26. The `@supports` recognises a WebKit that knows
// `content-visibility` but not `anchor-name`: nothing is skipped there, and the
// containment that skipping brings (the stacking context and the whole-pixel
// place of a message, D410) stays. An older one skips nothing by itself and
// must not get that containment, which clips what overflows. Drop the block
// once Safari before 26 is no longer supported.
// A raw `contentVisibility` is banned by ESLint: use this.

/** The `sx` fragment that skips an element off screen; `estimate` is its usual height in px. */
export const skipOffScreen = (
  estimate: number
): Record<string, string | Record<string, string>> => ({
  contentVisibility: 'auto',
  containIntrinsicSize: `auto ${String(estimate)}px`,
  '@supports (font: -apple-system-body) and (content-visibility: auto) and (not (anchor-name: --a))':
    {
      contentVisibility: 'visible',
      contain: 'layout style paint'
    }
})
