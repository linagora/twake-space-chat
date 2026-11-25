import { safeDecode } from '@/domain/safeDecode'

/** The room a path of the app opens, or null: the links of D15, framed or not. */
export function roomIdOfPath(path: string): string | null {
  const segment = /^(?:\/embed)?\/rooms\/([^/]+)/.exec(path)?.[1]
  if (segment === undefined) return null
  // A broken link names no room
  const roomId = safeDecode(segment)
  return roomId?.startsWith('!') ? roomId : null
}
