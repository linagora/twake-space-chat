export const EDGE_FADE_PX = 16

export const BELOW_HEADER_PX = 16

const topFadeStops = (inset: number): string =>
  [
    'transparent 0',
    `transparent ${String(inset - 40)}px`,
    `rgba(0,0,0,.05) ${String(inset - 24)}px`,
    `rgba(0,0,0,.15) ${String(inset - 8)}px`,
    `#000 ${String(inset + 8)}px`
  ].join(', ')

function gradientOf(...edges: string[]): string | undefined {
  const stops = edges.filter(Boolean).join(', ')
  return stops === '' ? undefined : `linear-gradient(to bottom, ${stops})`
}

export function fadeMask(
  topInset: number | undefined,
  bottomFadePx: number | undefined
): string | undefined {
  const topStops = topInset === undefined ? '' : topFadeStops(topInset)
  const bottom =
    bottomFadePx === undefined
      ? ''
      : `#000 calc(100% - ${String(bottomFadePx)}px), transparent`
  return gradientOf(topStops, bottom)
}

// Nothing shows through the bars that float over the messages
export function cutMask(
  topInset: number | undefined,
  bottomInset?: string
): string | undefined {
  const top =
    topInset === undefined
      ? ''
      : `transparent ${String(topInset - 8)}px, #000 ${String(topInset + 8)}px`
  const bottom =
    bottomInset === undefined
      ? ''
      : `#000 calc(100% - ${bottomInset} - ${String(EDGE_FADE_PX)}px), transparent calc(100% - ${bottomInset})`
  return gradientOf(top, bottom)
}

export const PAGE_FADE_PX = 40

export function markFaded(element: HTMLElement): void {
  const below = element.scrollHeight - element.scrollTop - element.clientHeight
  element.toggleAttribute('data-faded', below > 1)
}
