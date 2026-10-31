/** Name of the cache of the media worker (THUMBNAIL_CACHE of public/media-auth.js). */
const THUMBNAIL_CACHE = 'twake-chat.thumbnails'

/** Drops the thumbnails the media worker kept: they are of an account that left. */
export async function clearThumbnailCache(): Promise<void> {
  if (!('caches' in globalThis)) return
  // eslint-disable-next-line no-restricted-syntax -- expected: no Cache API (insecure context, private mode) means nothing was kept
  await globalThis.caches.delete(THUMBNAIL_CACHE).catch(() => false)
}
