// Local design system: a scroll bar that is not painted at rest and is
// painted while its pane scrolls (Clément, 2026-11-19; updates D244, reverses
// the timeline part of D255). Its place and its width never change, only its
// colour: what scrolls never moves sideways. Candidate for twake-ui.

/** The grey of the bars of the theme (`src/app/theme.ts`). */
const GREY = 'rgba(128, 128, 128, 0.45)'

/** How long the bar stays after the last scroll. */
const SHOWN_MS = 1500

/** Set on the scroller while its bar shows; the styles below read it. */
const SCROLLING = 'data-scrolling'

/**
 * Purpose: the styles of a scroller whose bar shows only while it scrolls.
 *
 * How it works: the bar always has its gutter and the thin width of the
 * theme, with a transparent thumb; the `data-scrolling` attribute that
 * `showBarOnScroll` sets turns the thumb grey. Nothing but a colour changes
 * between the two states, so no layout happens. The `::-webkit-scrollbar-thumb`
 * rules are for the browsers that ignore `scrollbar-color` (older Safari).
 * Spread it in the `sx` of an element that already has `overflowY: 'auto'`.
 *
 * Used by: Timeline, ChatShell (the `end` pane), Stack (`barOnScroll`, the
 * room list).
 */
export const barShownOnScroll = {
  scrollbarWidth: 'thin',
  scrollbarGutter: 'stable',
  scrollbarColor: 'transparent transparent',
  '&::-webkit-scrollbar-thumb': { backgroundColor: 'transparent' },
  [`&[${SCROLLING}]`]: { scrollbarColor: `${GREY} transparent` },
  [`&[${SCROLLING}]::-webkit-scrollbar-thumb`]: { backgroundColor: GREY }
} as const

/**
 * Purpose: marks a scroller with `data-scrolling` from its first scroll until
 * 1.5 s after its last one, so that `barShownOnScroll` paints its bar then.
 *
 * How it works: a passive `scroll` listener writes the attribute on the DOM
 * element itself, never through React state: a scroll renders nothing (the
 * timeline scroll is a hot path). The attribute is written only when absent
 * and one timer per element is started again at each scroll. Its signature
 * is the one of a React 19 ref callback that returns its cleanup, so it can
 * be given as a `ref`; an Effect can call it and return its result too.
 *
 * Used by: Timeline and ChatShell (from an Effect), Stack (as its `ref`).
 *
 * @returns the cleanup: stops listening, drops the timer and the mark.
 */
export function showBarOnScroll(element: HTMLElement): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined
  const hide = (): void => {
    element.removeAttribute(SCROLLING)
  }
  const show = (): void => {
    if (!element.hasAttribute(SCROLLING)) element.setAttribute(SCROLLING, '')
    clearTimeout(timer)
    timer = setTimeout(hide, SHOWN_MS)
  }
  element.addEventListener('scroll', show, { passive: true })
  return () => {
    element.removeEventListener('scroll', show)
    clearTimeout(timer)
    hide()
  }
}
