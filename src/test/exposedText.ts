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

export function isHiddenFromReaders(el: Element): boolean {
  return el.closest('[aria-hidden="true"]') !== null
}
