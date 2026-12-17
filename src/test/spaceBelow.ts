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
