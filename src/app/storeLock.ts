/**
 * The Web Lock of the keys store, page and worker alike. One owner holds
 * the keys store of a device: two Rust crypto instances on one IndexedDB
 * store corrupt it (DECISION.md D19). The lock is held until
 * `release`, or until another owner steals it: then `onLost`, and the store
 * must not be used any more. Null when another owner holds it.
 */
export function holdStoreLock(
  homeserverUrl: string,
  options: LockOptions,
  onLost: () => void
): Promise<{ release: () => void } | null> {
  let release = (): void => undefined
  const held = new Promise<void>(resolve => {
    release = resolve
  })
  let isHeld = false
  return new Promise(resolve => {
    navigator.locks
      .request(`twake-chat:${homeserverUrl}`, options, lock => {
        if (!lock) {
          resolve(null)
          return undefined
        }
        isHeld = true
        resolve({ release })
        return held
      })
      .catch(() => {
        // Stolen by another owner after the grant
        if (isHeld) onLost()
        // Never granted: still held elsewhere after the wait
        else resolve(null)
      })
  })
}
