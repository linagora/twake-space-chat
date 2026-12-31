import { expected } from '@/domain/expected'

import { thumbnailStoreName } from './thumbnailCache'

/** A thumbnail the media worker kept, read without a request nor a token. */
export async function readKeptThumbnail(
  userId: string,
  url: string
): Promise<Blob | null> {
  if (!('caches' in globalThis)) return null
  const kept = await globalThis.caches
    .match(url, { cacheName: thumbnailStoreName(userId) })
    .catch(expected('a blocked Cache API reads as no copy'))
  return kept?.ok ? kept.blob() : null
}
