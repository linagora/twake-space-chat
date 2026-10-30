import { type QueryCache } from '@tanstack/react-query'

/**
 * Frees the blob URL of a media query once react-query drops it (no screen
 * used it for `MEDIA_GC_MS`): the file leaves memory with it. Set up once,
 * where the cache is made; returns its unsubscribe.
 */
export function revokeMediaUrls(
  cache: QueryCache,
  /** A URL some player still holds, e.g. the corner one: kept. */
  isHeld: (url: string) => boolean = () => false
): () => void {
  return cache.subscribe(event => {
    if (event.type !== 'removed') return
    const [feature] = event.query.queryKey as readonly unknown[]
    if (feature !== 'media') return
    const data: unknown = event.query.state.data
    if (typeof data !== 'string' || !data.startsWith('blob:')) return
    // The PDF one carries a #fragment for the viewer
    const url = data.split('#')[0] ?? data
    if (!isHeld(url)) URL.revokeObjectURL(url)
  })
}
