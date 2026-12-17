type Side = 'Left' | 'Right' | 'Top'

function unitsOf(value: string): number {
  if (value === '' || value === '0px') return 0
  const px = /^(-?[\d.]+)px$/.exec(value)
  if (px) return Number(px[1]) / 8
  const times = /^calc\((-?[\d.]+) \* var\(--twake-spacing\)/.exec(value)
  if (times) return Number(times[1])
  return value.startsWith('var(--twake-spacing)') ? 1 : 0
}

export function insetFromPane(
  element: HTMLElement,
  side: Side,
  stopAt: string,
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
