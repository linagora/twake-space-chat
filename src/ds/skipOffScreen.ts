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

const OLD_WEBKIT =
  '@supports (font: -apple-system-body) and (content-visibility: auto) and (not (anchor-name: --a))'

// Skipping brings paint containment, which clips at the edge of the element;
// `overflow-clip-margin` widens that clip for what overflows on purpose (the
// quick reactions over a message). WebKit, 26 included, knows no
// `overflow-clip-margin`: there such an element is never skipped and keeps
// layout and style containment, without paint (D410 stays, nothing clipped).
const NO_CLIP_MARGIN =
  '@supports (content-visibility: auto) and (not (overflow-clip-margin: 1px))'

/**
 * The `sx` fragment that skips an element off screen; `estimate` is its usual
 * height in px, `clipMargin` how far what it draws may overflow its edges.
 */
export const skipOffScreen = (
  estimate: number,
  clipMargin?: string
): Record<string, string | Record<string, string>> => ({
  contentVisibility: 'auto',
  containIntrinsicSize: `auto ${String(estimate)}px`,
  ...(clipMargin === undefined
    ? {
        [OLD_WEBKIT]: {
          contentVisibility: 'visible',
          contain: 'layout style paint'
        }
      }
    : {
        overflowClipMargin: clipMargin,
        [NO_CLIP_MARGIN]: {
          contentVisibility: 'visible',
          contain: 'layout style'
        }
      })
})
