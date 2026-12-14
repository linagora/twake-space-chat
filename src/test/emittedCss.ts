/** The CSS rules emitted for the element (a media or scheme rule is one
 * rule, its selector included): jsdom resolves no padding longhand. */
export function emittedRules(element: HTMLElement): string[] {
  const own = [...element.classList].filter(name => name.startsWith('css-'))
  return [...document.querySelectorAll('style')]
    .flatMap(sheet => [...(sheet.sheet?.cssRules ?? [])])
    .filter(rule => own.some(name => rule.cssText.includes(`.${name}`)))
    .map(rule => rule.cssText)
}

/** The CSS emitted for the element, all its rules. */
export function emittedCss(element: HTMLElement): string {
  return emittedRules(element).join('\n')
}
