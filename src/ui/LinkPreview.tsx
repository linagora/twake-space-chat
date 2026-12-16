import { useQuery, type UseQueryResult } from '@tanstack/react-query'
import { type ReactElement } from 'react'

import { type LinkPreview as Preview } from '@/application/ports/ChatRepository'
import {
  isWidePicture,
  LinkPreviewCard,
  THUMBNAIL
} from '@/ds/LinkPreviewCard/LinkPreviewCard'

import { useChatApp } from './chatAppContext'
import { chatKeys } from './queries'
import { useMediaUrl } from './useMediaUrl'

/**
 * What the homeserver says of a web link: asked once per page and kept, so
 * the timeline and the links of the info share one request.
 */
export function useLinkPreview(
  roomId: string,
  href: string
): UseQueryResult<Preview | null> {
  const { app, accountKey } = useChatApp()
  return useQuery({
    queryKey: chatKeys.linkPreview(accountKey, roomId, href),
    staleTime: Infinity,
    queryFn: () => app.attachments.fetchLinkPreview(roomId, href)
  })
}

/**
 * A web link as the homeserver previews it, under its message; nothing while
 * it is asked or when the page says nothing of itself.
 */
export function LinkPreview({
  roomId,
  href,
  isCompact
}: {
  roomId: string
  href: string
  /** A small picture even when it is wide: several on top fill the screen (D508). */
  isCompact: boolean
}): ReactElement | null {
  const { data } = useLinkPreview(roomId, href)
  // A wide picture whole, on top; any other a square beside the text, the
  // thumbnail of the Links tab, one request for both, sharp at 2x (D508)
  const isWide =
    !isCompact && isWidePicture(data?.imageWidth, data?.imageHeight)
  const imageSrc = useMediaUrl(
    data?.imageMxc ?? null,
    isWide ? 640 : THUMBNAIL * 2,
    isWide ? 'scale' : 'crop'
  )
  if (!data || (!data.title && !data.description && !data.imageMxc)) return null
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
