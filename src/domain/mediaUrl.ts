/** Largest side drawn for an avatar this small (px): one 96 px thumbnail serves them all. */
const SMALL_AVATAR_MAX = 48
const SMALL_THUMBNAIL = 96
const LARGE_THUMBNAIL = 320

/**
 * The thumbnail to ask for an avatar drawn at `size` px: two buckets, so a
 * person is fetched once for the lists and the messages (not once per size).
 */
export function avatarThumbnailSize(size: number): number {
  return size <= SMALL_AVATAR_MAX ? SMALL_THUMBNAIL : LARGE_THUMBNAIL
}

/**
 * The authenticated media URL of a thumbnail on the homeserver, which a
 * service worker can answer with the token. Null for an MXC URL that is not
 * `mxc://server/id`.
 */
export function thumbnailMediaUrl(
  homeserverUrl: string,
  mxcUrl: string,
  size: number,
  method: 'crop' | 'scale'
): string | null {
  const match = /^mxc:\/\/([^/?#]+)\/([^/?#]+)$/.exec(mxcUrl)
  if (!match) return null
  const [, server, id] = match
  const base = homeserverUrl.replace(/\/+$/, '')
  return (
    `${base}/_matrix/client/v1/media/thumbnail/` +
    `${encodeURIComponent(server ?? '')}/${encodeURIComponent(id ?? '')}` +
    `?width=${String(size)}&height=${String(size)}&method=${method}&allow_redirect=true`
  )
}
