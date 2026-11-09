// What a window of the browser opened by the page (Document Picture-in-Picture)
// needs to look like the page: its styles and the attributes of its root.

/** The rules of an inline sheet; a file is loaded again instead. */
const rulesOf = (sheet: CSSStyleSheet): string[] => {
  if (sheet.href) return []
  try {
    return Array.from(sheet.cssRules, rule => rule.cssText)
  } catch {
    // ponytail: a sheet of another origin cannot be read: left out
    return []
  }
}

/**
 * Copies once the styles of the page into `target`: the rules of its inline
 * sheets (Emotion inserts them one by one, so the elements look empty) and
 * its style sheet files, loaded again by their absolute address, as the
 * window is `about:blank`. Used by: PipCall.
 */
export function copyStyles(source: Document, target: Document): void {
  const css = Array.from(source.styleSheets).flatMap(rulesOf)
  for (const link of source.querySelectorAll<HTMLLinkElement>(
    'link[rel="stylesheet"]'
  )) {
    const copy = target.createElement('link')
    copy.rel = 'stylesheet'
    copy.href = link.href
    target.head.append(copy)
  }
  const style = target.createElement('style')
  style.textContent = css.join('\n')
  target.head.append(style)
}

const copyRoot = (source: Element, target: Element): void => {
  for (const { name } of Array.from(target.attributes)) {
    if (!source.hasAttribute(name)) target.removeAttribute(name)
  }
  for (const { name, value } of Array.from(source.attributes)) {
    target.setAttribute(name, value)
  }
}

/**
 * Gives `target` the attributes of the root of `source` (the theme, the
 * language), and again whenever they change, until the returned function is
 * called. Used by: PipCall.
 */
export function followRoot(source: Document, target: Document): () => void {
  copyRoot(source.documentElement, target.documentElement)
  const observer = new MutationObserver(() => {
    copyRoot(source.documentElement, target.documentElement)
  })
  observer.observe(source.documentElement, { attributes: true })
  return () => {
    observer.disconnect()
  }
}
