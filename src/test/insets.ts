type Side = 'Left' | 'Right' | 'Top'

/** A computed padding or margin as theme spacing units: `calc(2 * var(--twake-spacing))` is 2, an empty value 0. */
function unitsOf(value: string): number {
  if (value === '' || value === '0px') return 0
  const px = /^(-?[\d.]+)px$/.exec(value)
  if (px) return Number(px[1]) / 8
  const times = /^calc\((-?[\d.]+) \* var\(--twake-spacing\)/.exec(value)
  if (times) return Number(times[1])
  return value.startsWith('var(--twake-spacing)') ? 1 : 0
}

/**
 * How far `element` stands from the edge of its pane, in theme spacing units:
 * the paddings and margins of its ancestors up to the pane (the first ancestor
 * that holds `stopAt`), and its own margin. What a reader sees as
 * « it touches the edge » is an inset of 0.
 */
export function insetFromPane(
  element: HTMLElement,
  side: Side,
  stopAt: string,
  /** The padding of the element itself counts: a box, not a button. */
  isBox = false
): number {
  let total = 0
  for (
    let node: HTMLElement | null = element;
    node && !node.querySelector(stopAt);
    node = node.parentElement
  ) {
    const style = getComputedStyle(node)
    total += unitsOf(style.getPropertyValue(`margin-${side.toLowerCase()}`))
    if (node !== element || isBox) {
      total += unitsOf(style.getPropertyValue(`padding-${side.toLowerCase()}`))
    }
  }
  return total
}
