const SMALL_AVATAR_MAX = 48
const SMALL_THUMBNAIL = 96
const LARGE_THUMBNAIL = 320

export function avatarThumbnailSize(size: number): number {
  return size <= SMALL_AVATAR_MAX ? SMALL_THUMBNAIL : LARGE_THUMBNAIL
}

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
