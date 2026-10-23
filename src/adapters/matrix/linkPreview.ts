import { type LinkPreview } from '@/application/ports/ChatRepository'

const text = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() !== '' ? value.trim() : null

// A number, or its text: the tags of a page are strings, Synapse parses some
const size = (value: unknown): number | null => {
  const n = Number(value)
  return value !== null && value !== '' && Number.isFinite(n) && n > 0
    ? n
    : null
}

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
    imageMxc: image?.startsWith('mxc://') ? image : null,
    imageWidth: size(response['og:image:width']),
    imageHeight: size(response['og:image:height'])
  }
  return (preview.title ?? preview.description ?? preview.imageMxc)
    ? preview
    : null
}
