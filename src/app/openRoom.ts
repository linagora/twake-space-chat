/** The room a path of the app opens, or null: the links of D15, framed or not. */
export function roomIdOfPath(path: string): string | null {
  const segment = /^(?:\/embed)?\/rooms\/([^/]+)/.exec(path)?.[1]
  if (segment === undefined) return null
  try {
    const roomId = decodeURIComponent(segment)
    return roomId.startsWith('!') ? roomId : null
    // eslint-disable-next-line no-restricted-syntax -- expected: a broken link names no room
  } catch {
    return null
  }
}
