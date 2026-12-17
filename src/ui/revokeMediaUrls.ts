import { type QueryCache } from '@tanstack/react-query'

export function revokeMediaUrls(
  cache: QueryCache,
  isHeld: (url: string) => boolean = () => false
): () => void {
  return cache.subscribe(event => {
    if (event.type !== 'removed') return
    const [feature] = event.query.queryKey as readonly unknown[]
    if (feature !== 'media') return
    const data: unknown = event.query.state.data
    if (typeof data !== 'string' || !data.startsWith('blob:')) return
    const url = data.split('#')[0] ?? data
    if (!isHeld(url)) URL.revokeObjectURL(url)
  })
}
