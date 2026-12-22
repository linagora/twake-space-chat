type Why<W extends string> = W extends '' ? never : W

export function expected<W extends string, T = undefined>(
  _why: Why<W>,
  fallback?: T
): (error: unknown) => T {
  return () => fallback as T
}

export function ignoreExpected<W extends string>(
  _error: unknown,
  _why: Why<W>
): void {
  // nothing to do: the reason is the documentation
}
