interface Held {
  release: () => void
}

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
        if (isHeld) onLost()
        // Never granted: still held elsewhere after the wait
        else resolve(null)
      })
  })
}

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
