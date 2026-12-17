import { expected } from '@/domain/expected'
import { STORAGE_KEYS } from '@/domain/extensions'
const THUMBNAIL_CACHE = STORAGE_KEYS.thumbnailCache

export const thumbnailStoreName = (userId: string): string =>
  THUMBNAIL_CACHE + userId

export async function clearThumbnailCache(userId: string): Promise<void> {
  if (!('caches' in globalThis)) return
  await globalThis.caches
    .delete(thumbnailStoreName(userId))
    .catch(
      expected(
        'no Cache API (insecure context, private mode) means nothing was kept',
        false
      )
    )
}
