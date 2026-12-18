const rulesOf = (sheet: CSSStyleSheet): string[] => {
  if (sheet.href) return []
  try {
    return Array.from(sheet.cssRules, rule => rule.cssText)
  } catch {
    return []
  }
}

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
