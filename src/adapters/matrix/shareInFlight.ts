/**
 * Runs `read` for `key` unless one is already running: concurrent callers
 * share its promise, a call made after it ended runs `read` again.
 */
export function shareInFlight<T>(
  running: Map<string, Promise<T>>,
  key: string,
  read: () => Promise<T>
): Promise<T> {
  const shared = running.get(key) ?? read().finally(() => running.delete(key))
  running.set(key, shared)
  return shared
}
