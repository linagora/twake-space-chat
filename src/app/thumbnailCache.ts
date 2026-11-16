import { STORAGE_KEYS } from '@/domain/extensions'
/** Prefix of the store of one account (THUMBNAIL_CACHE of public/media-auth.js). */
const THUMBNAIL_CACHE = STORAGE_KEYS.thumbnailCache

/** The store the media worker keeps the thumbnails of an account in. */
export const thumbnailStoreName = (userId: string): string =>
  THUMBNAIL_CACHE + userId

/** Drops the thumbnails of an account that left; the others keep theirs. */
export async function clearThumbnailCache(userId: string): Promise<void> {
  if (!('caches' in globalThis)) return
  // eslint-disable-next-line no-restricted-syntax -- expected: no Cache API (insecure context, private mode) means nothing was kept
  await globalThis.caches.delete(thumbnailStoreName(userId)).catch(() => false)
}
