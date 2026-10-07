import { type LinkPreview } from '@/application/ports/ChatRepository'

const text = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() !== '' ? value.trim() : null

/**
 * The Open Graph tags of `preview_url` as the app reads them; null when the
 * homeserver found nothing to show.
 */
export function readLinkPreview(
  response: Record<string, unknown>
): LinkPreview | null {
  const image = text(response['og:image'])
  const preview: LinkPreview = {
    title: text(response['og:title']),
    description: text(response['og:description']),
    siteName: text(response['og:site_name']),
    // Only a picture the homeserver keeps: never one of the site itself
    imageMxc: image?.startsWith('mxc://') ? image : null
  }
  return (preview.title ?? preview.description ?? preview.imageMxc)
    ? preview
    : null
}
