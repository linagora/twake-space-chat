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

const ROW_PICTURE = 24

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

function PreviewCard({
  href,
  data
}: {
  href: string
  data: Preview
}): ReactElement {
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

export function LinkPreviews({
  roomId,
  hrefs
}: {
  roomId: string
  hrefs: readonly string[]
}): ReactElement | null {
  const { app, accountKey } = useChatApp()
  const shown = useQueries({
    queries: hrefs.map(href => linkPreviewQuery(app, accountKey, roomId, href)),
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
