import {
  queryOptions,
  useQueries,
  useQuery,
  type UseQueryOptions,
  type UseQueryResult
} from '@tanstack/react-query'
import { type ReactElement } from 'react'

import { type ChatApp } from '@/app/createChatApp'
import { type LinkPreview as Preview } from '@/application/ports/ChatRepository'
import {
  isWidePicture,
  LinkPreviewCard,
  THUMBNAIL
} from '@/ds/LinkPreviewCard/LinkPreviewCard'
import { LinkPreviewFrame } from '@/ds/LinkPreviewRow/LinkPreviewFrame'
import { LinkPreviewRow } from '@/ds/LinkPreviewRow/LinkPreviewRow'

import { useChatApp } from './chatAppContext'
import { chatKeys } from './queries'
import { useMediaUrl } from './useMediaUrl'

/** The picture of a row is 24 px; twice that is sharp at 2x. */
const ROW_PICTURE = 24

/**
 * The one definition of the request for a web link, shared by the timeline
 * and the links of the info: asked once per page and kept. A failed page
 * counts as silent at once: retries would hold back the whole frame.
 */
function linkPreviewQuery(
  app: ChatApp,
  accountKey: string,
  roomId: string,
  href: string
): UseQueryOptions<
  Preview | null,
  Error,
  Preview | null,
  ReturnType<typeof chatKeys.linkPreview>
> {
  return queryOptions({
    queryKey: chatKeys.linkPreview(accountKey, roomId, href),
    staleTime: Infinity,
    retry: false,
    queryFn: () => app.attachments.fetchLinkPreview(roomId, href)
  })
}

/** What the homeserver says of a web link. */
export function useLinkPreview(
  roomId: string,
  href: string
): UseQueryResult<Preview | null> {
  const { app, accountKey } = useChatApp()
  return useQuery(linkPreviewQuery(app, accountKey, roomId, href))
}

const hasContent = (data: Preview | null | undefined): data is Preview =>
  data !== null &&
  data !== undefined &&
  [data.title, data.description, data.imageMxc].some(Boolean)

/** The first previewed page, in full: a wide picture goes on top (D508). */
function PreviewCard({
  href,
  data
}: {
  href: string
  data: Preview
}): ReactElement {
  // A wide picture whole, on top; any other a square beside the text, the
  // thumbnail of the Links tab, one request for both, sharp at 2x (D508)
  const isWide = isWidePicture(data.imageWidth, data.imageHeight)
  const imageSrc = useMediaUrl(
    data.imageMxc,
    isWide ? 640 : THUMBNAIL * 2,
    isWide ? 'scale' : 'crop'
  )
  return (
    <LinkPreviewCard
      href={href}
      title={data.title}
      description={data.description}
      siteName={data.siteName}
      imageSrc={imageSrc}
      hasImage={Boolean(data.imageMxc)}
      imageWidth={isWide ? data.imageWidth : null}
      imageHeight={isWide ? data.imageHeight : null}
    />
  )
}

function PreviewRow({
  href,
  data
}: {
  href: string
  data: Preview
}): ReactElement {
  const imageSrc = useMediaUrl(data.imageMxc, ROW_PICTURE * 2, 'crop')
  return <LinkPreviewRow href={href} title={data.title} imageSrc={imageSrc} />
}

/**
 * The web links of a message as the homeserver previews them, in one frame:
 * the first page that says something of itself is the card, each next one a
 * row. Pages that say nothing are left out, so the next takes their place.
 * Nothing while they are asked.
 *
 * Used by: MessageItem.
 */
export function LinkPreviews({
  roomId,
  hrefs
}: {
  roomId: string
  hrefs: readonly string[]
}): ReactElement | null {
  const { app, accountKey } = useChatApp()
  // Same key and function as useLinkPreview: one request per page, shared
  const shown = useQueries({
    queries: hrefs.map(href => linkPreviewQuery(app, accountKey, roomId, href)),
    // Nothing until every page has answered: a late first page must not
    // turn the card into a row
    combine: results =>
      results.some(r => r.isPending)
        ? []
        : hrefs.flatMap((href, i) => {
            const data = results[i]?.data
            return hasContent(data) ? [{ href, data }] : []
          })
  })
  const [first, ...rest] = shown
  if (!first) return null
  return (
    <LinkPreviewFrame>
      <PreviewCard href={first.href} data={first.data} />
      {rest.map(({ href, data }) => (
        <PreviewRow key={href} href={href} data={data} />
      ))}
    </LinkPreviewFrame>
  )
}
