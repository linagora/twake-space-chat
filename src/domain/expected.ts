// A failure that is part of the design, said with its reason. Prefer these
// to an empty `catch {}` or `.catch(() => undefined)`: the lint rule
// SILENT_CATCH (eslint.config.js) refuses those, and a disable comment would
// also silence every other no-restricted-syntax selector on the line.
type Why<W extends string> = W extends '' ? never : W

/** `.catch(expected('why'))`: the failure is dropped, the promise gives `fallback`. */
export function expected<W extends string, T = undefined>(
  _why: Why<W>,
  fallback?: T
): (error: unknown) => T {
  return () => fallback as T
}

/** `catch (error) { ignoreExpected(error, 'why') }`: the failure is dropped. */
export function ignoreExpected<W extends string>(
  _error: unknown,
  _why: Why<W>
): void {
  // nothing to do: the reason is the documentation
}
