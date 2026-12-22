export const px = (length: string): number =>
  length.endsWith('rem') ? parseFloat(length) * 16 : parseFloat(length)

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
      if (name === '--twake-spacing') return '8px'
      return fallback ?? '0px'
    }
  )
}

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

export function resolvePx(element: Element, value: string): number {
  return evaluate(withVars(element, value))
}
