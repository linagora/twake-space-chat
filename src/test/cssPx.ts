/** A computed length as pixels: « 1rem » is 16 px, « 12px » is 12 px. */
export const px = (length: string): number =>
  length.endsWith('rem') ? parseFloat(length) * 16 : parseFloat(length)

/** The var() of a length, read on `element` and its ancestors. */
function withVars(element: Element, value: string): string {
  return value.replace(
    /var\((--[\w-]+)\s*(?:,\s*([^)]+))?\)/g,
    (_match, name: string, fallback?: string) => {
      for (
        let node: Element | null = element;
        node;
        node = node.parentElement
      ) {
        const found = getComputedStyle(node).getPropertyValue(name).trim()
        if (found) return found
      }
      // The unit of the theme is set on the page by the real app only
      if (name === '--twake-spacing') return '8px'
      return fallback ?? '0px'
    }
  )
}

/** Evaluates calc(), max(), min(), + - * / and px / rem; whatever the nesting. */
function evaluate(expression: string): number {
  const tokens = expression.match(/-?\d*\.?\d+(?:px|rem)?|[a-z]+\(|[()+\-*/,]/g)
  if (!tokens) return 0
  let at = 0
  const next = (): string | undefined => tokens[at++]
  const peek = (): string | undefined => tokens[at]
  function factor(): number {
    const token = next() ?? ''
    if (token === '(') {
      const inner = sum()
      next()
      return inner
    }
    if (/^[a-z]+\($/.test(token)) {
      const args = [sum()]
      while (peek() === ',') {
        next()
        args.push(sum())
      }
      next()
      if (token === 'max(') return Math.max(...args)
      if (token === 'min(') return Math.min(...args)
      return args[0] ?? 0
    }
    return px(token) || 0
  }
  function product(): number {
    let result = factor()
    while (peek() === '*' || peek() === '/') {
      const operator = next()
      const right = factor()
      result = operator === '*' ? result * right : result / right
    }
    return result
  }
  function sum(): number {
    let result = product()
    while (peek() === '+' || peek() === '-') {
      const operator = next()
      const right = product()
      result = operator === '+' ? result + right : result - right
    }
    return result
  }
  return sum()
}

/** A CSS length (`var()`, `calc`, `max`, `min`, nested), read on `element`, in px. */
export function resolvePx(element: Element, value: string): number {
  return evaluate(withVars(element, value))
}
