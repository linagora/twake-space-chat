/**
 * What assistive technology reads under `root`: its text, the parts hidden
 * with `aria-hidden="true"` left out. jsdom turns no flex item into a block,
 * so only this tells whether a name drawn in pieces is read whole.
 */
export function exposedText(root: Element): string {
  return Array.from(root.childNodes)
    .map(node =>
      node instanceof Element
        ? node.getAttribute('aria-hidden') === 'true'
          ? ''
          : exposedText(node)
        : (node.textContent ?? '')
    )
    .join('')
}

/** True when `el` is, or sits in, a part hidden from assistive technology. */
export function isHiddenFromReaders(el: Element): boolean {
  return el.closest('[aria-hidden="true"]') !== null
}
