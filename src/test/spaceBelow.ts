// The space under an element down to the edge of `frame`: the bottom
// padding of the frame, and the bottom margin and padding of every box that
// closes at the same time as the element (it is the last of its parent).
// The own padding of the element is not counted: measure the row, not a
// wrapper, so that the result does not depend on which box carries the space.
// jsdom lays nothing out: this reads the styles that make that space.
// The spacing of the theme is a CSS variable on the root: « calc(2 *
// var(--twake-spacing)) » is 16 px
export const px = (value: string): number => {
  const root = getComputedStyle(document.documentElement)
  const plain = value.replace(/var\((--[\w-]+)\)/g, (_, name: string) =>
    root.getPropertyValue(name).trim()
  )
  const product = /^calc\(([\d.]+) \* ([\d.]+)px\)$/.exec(plain)
  return product
    ? Number(product[1]) * Number(product[2])
    : Number.parseFloat(plain) || 0
}

export const spaceBelow = (
  element: HTMLElement,
  frame: HTMLElement
): number => {
  let space = px(getComputedStyle(frame).paddingBottom)
  let node = element
  while (node !== frame) {
    const style = getComputedStyle(node)
    space += px(style.marginBottom)
    if (node !== element) space += px(style.paddingBottom)
    const parent = node.parentElement
    if (parent?.lastElementChild !== node) return Number.NaN
    node = parent
  }
  return space
}
