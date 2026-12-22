import { safeDecode } from '@/domain/safeDecode'

export function roomIdOfPath(path: string): string | null {
  const segment = /^(?:\/embed)?\/rooms\/([^/]+)/.exec(path)?.[1]
  if (segment === undefined) return null
  const roomId = safeDecode(segment)
  return roomId?.startsWith('!') ? roomId : null
}
