/** What the user chose for a thread, over what taking part implies (D60). */
export type ThreadPref = 'follow' | 'unfollow' | 'mute'

export interface ThreadPrefEntry {
  roomId: string
  threadId: string
  pref: ThreadPref
}

/** Whether the user follows a thread, and whether it is silenced. */
export interface ThreadFollow {
  isFollowing: boolean
  isMuted: boolean
}

/** The oldest are dropped past this. */
export const MAX_THREAD_PREFS = 500

const PREFS: readonly unknown[] = ['follow', 'unfollow', 'mute']

/** What the account data holds, whatever a client wrote there. */
export function readThreadPrefs(content: unknown): ThreadPrefEntry[] {
  const list = (content as { threads?: unknown } | undefined)?.threads
  if (!Array.isArray(list)) return []
  return list.filter(
    (entry): entry is ThreadPrefEntry =>
      typeof entry === 'object' &&
      entry !== null &&
      typeof (entry as ThreadPrefEntry).roomId === 'string' &&
      typeof (entry as ThreadPrefEntry).threadId === 'string' &&
      PREFS.includes((entry as ThreadPrefEntry).pref)
  )
}

/** Sets the choice for one thread; the newest come first. */
export function withThreadPref(
  entries: readonly ThreadPrefEntry[],
  roomId: string,
  threadId: string,
  pref: ThreadPref
): ThreadPrefEntry[] {
  const others = entries.filter(
    entry => entry.roomId !== roomId || entry.threadId !== threadId
  )
  return [{ roomId, threadId, pref }, ...others].slice(0, MAX_THREAD_PREFS)
}

/**
 * The choice beats taking part; a muted thread is still followed. In a room
 * that follows every thread (« Advanced settings »), a thread without a
 * choice is followed even when the user never wrote in it.
 */
export function resolveThreadFollow(
  isParticipating: boolean,
  pref: ThreadPref | undefined,
  followsAllThreads = false
): ThreadFollow {
  return {
    isFollowing:
      pref === undefined
        ? isParticipating || followsAllThreads
        : pref !== 'unfollow',
    isMuted: pref === 'mute'
  }
}
