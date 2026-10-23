interface Held {
  release: () => void
}

/** The account whose keys store a lock guards. */
export interface LockedAccount {
  homeserverUrl: string
  userId: string
}

function holdLock(
  name: string,
  options: LockOptions,
  onLost: () => void
): Promise<Held | null> {
  let release = (): void => undefined
  const held = new Promise<void>(resolve => {
    release = resolve
  })
  let isHeld = false
  return new Promise(resolve => {
    navigator.locks
      .request(name, options, lock => {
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

/**
 * The Web Lock of the keys store, page and worker alike. One owner holds
 * the keys store of a device: two Rust crypto instances on one IndexedDB
 * store corrupt it (DECISION.md D19). The lock is held until
 * `release`, or until another owner steals it: then `onLost`, and the store
 * must not be used any more. Null when another owner holds it.
 *
 * Two locks, taken in this order: the one of the homeserver, which builds
 * before multi-account hold alone, and the one of the account, which the
 * next ones will hold alone so that two accounts of one homeserver run
 * side by side (docs/multi-account-plan.md, Phase 1). While builds of both
 * kinds may run at once, holding both keeps each of them out of the other's
 * store.
 */
export async function holdStoreLock(
  account: LockedAccount,
  options: LockOptions,
  onLost: () => void
): Promise<Held | null> {
  let isLost = false
  let ofServer: Held | null = null
  let ofAccount: Held | null = null
  const lose = (): void => {
    if (isLost) return
    isLost = true
    // A thief that takes one lock only (a later build): the other one goes
    // too, or it would stay held by an owner that stopped
    ofServer?.release()
    ofAccount?.release()
    onLost()
  }
  ofServer = await holdLock(
    `twake-chat:${account.homeserverUrl}`,
    options,
    lose
  )
  if (!ofServer) return null
  ofAccount = await holdLock(`twake-chat:${account.userId}`, options, lose)
  if (!ofAccount) {
    ofServer.release()
    return null
  }
  const held = { ofServer, ofAccount }
  return {
    release: () => {
      held.ofAccount.release()
      held.ofServer.release()
    }
  }
}
