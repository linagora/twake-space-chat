export type ThreadPref = 'follow' | 'unfollow' | 'mute'

export interface ThreadPrefEntry {
  roomId: string
  threadId: string
  pref: ThreadPref
}

export interface ThreadFollow {
  isFollowing: boolean
  isMuted: boolean
}

export const MAX_THREAD_PREFS = 500

const PREFS: readonly unknown[] = ['follow', 'unfollow', 'mute']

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
