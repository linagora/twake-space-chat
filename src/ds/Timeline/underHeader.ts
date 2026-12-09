/** The fade between the header and the first fully shown message, in px. */
const HEADER_FADE_PX = 16

/** The bottom fades of the list, as `mask-image` layers (see Timeline). */
export interface BottomFades {
  /** While more lies below. */
  fade: string
  /** The same while the composer floats over the bottom. */
  floatingFade: string
  /** Selector prefix of a list under a floating composer. */
  floats: string
}

/** How far a message starts below the header, once the fade is done. */
export const BELOW_HEADER_PX = HEADER_FADE_PX

/**
 * The mask of a list that scrolls under a floating header: transparent over
 * the header, then a progressive fade to opaque; plus the fade of the bottom
 * when the reader is not at the very bottom.
 *
 * How it works: a mask, not a colour gradient, so that it hides the
 * messages whatever lies behind them (light, dark, a custom colour, a
 * wallpaper). Two layers, the top one and the bottom one, are intersected
 * (`mask-composite`; the `-webkit-` form for Safari).
 *
 * Used by: Timeline.
 */
export function underHeader(
  inset: number,
  { fade, floatingFade, floats }: BottomFades
): Record<string, unknown> {
  const top = `linear-gradient(to bottom, transparent ${String(inset)}px, #000 ${String(inset + HEADER_FADE_PX)}px)`
  return {
    maskImage: `${top}, linear-gradient(#000, #000)`,
    maskComposite: 'intersect',
    WebkitMaskComposite: 'source-in',
    '&[data-faded]': { maskImage: `${top}, ${fade}` },
    [`${floats} &[data-faded]`]: { maskImage: `${top}, ${floatingFade}` }
  }
}
