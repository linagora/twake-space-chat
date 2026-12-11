/** What a reader of the screen sees of the Twake Tasks app icon in an element. */
export const TASKS_GREEN = ['#00D17A', '#00B0F5']

const stopColors = (gradient: Element): string[] =>
  [...gradient.querySelectorAll('stop')].map(stop =>
    (
      stop.getAttribute('stop-color') ?? (stop as SVGElement).style.stopColor
    ).toUpperCase()
  )

/** The gradients of the first svg of `element`: id and stop colours. */
export const gradientsOf = (
  element: Element
): { id: string; stops: string[] }[] =>
  [
    ...(element.querySelector('svg')?.querySelectorAll('linearGradient') ?? [])
  ].map(gradient => ({ id: gradient.id, stops: stopColors(gradient) }))

/** True when the svg paints with a gradient (`url(#id)`) defined in itself. */
export const paintsWithOwnGradient = (
  element: Element,
  stops: string[]
): boolean => {
  const svg = element.querySelector('svg')
  if (!svg) return false
  return gradientsOf(element).some(
    ({ id, stops: have }) =>
      id !== '' &&
      JSON.stringify(have) === JSON.stringify(stops) &&
      [...svg.querySelectorAll('[fill]')].some(
        node => node.getAttribute('fill') === `url(#${id})`
      )
  )
}

export const hasNoGradient = (element: Element): boolean =>
  gradientsOf(element).length === 0

/** True when no gradient of the first svg of `element` is the green of Tasks. */
export const hasNoGreenGradient = (element: Element): boolean =>
  !gradientsOf(element).some(({ stops }) =>
    stops.some(stop => TASKS_GREEN.includes(stop))
  )
