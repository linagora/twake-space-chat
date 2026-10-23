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
 * Two locks, taken in this order. The one of the homeserver, shared: the
 * accounts of one homeserver run side by side, while a build of before
 * multi-account, which holds it alone and exclusive, stays out (and a steal
 * takes it from that build). Then the one of the account, exclusive: one
 * owner per keys store (docs/multi-account-plan.md, D368).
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
    // A thief that takes one lock only: the other one goes too, or it
    // would stay held by an owner that stopped
    ofServer?.release()
    ofAccount?.release()
    onLost()
  }
  const serverLock = `twake-chat:${account.homeserverUrl}`
  const { steal = false, ...waiting } = options
  ofServer = await holdLock(
    serverLock,
    { ...(steal ? { ifAvailable: true } : waiting), mode: 'shared' },
    lose
  )
  if (!ofServer && steal) {
    // A build of before holds it exclusive: taken from it, then shared
    const taken = await holdLock(serverLock, { steal: true }, () => undefined)
    taken?.release()
    ofServer = await holdLock(serverLock, { mode: 'shared' }, lose)
  }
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
