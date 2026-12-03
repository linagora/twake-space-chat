/** The CSS emitted for the element: jsdom resolves no padding longhand. */
export function emittedCss(element: HTMLElement): string {
  const own = [...element.classList].filter(name => name.startsWith('css-'))
  return [...document.querySelectorAll('style')]
    .flatMap(sheet => [...(sheet.sheet?.cssRules ?? [])])
    .filter(rule => own.some(name => rule.cssText.includes(`.${name}`)))
    .map(rule => rule.cssText)
    .join('\n')
}
