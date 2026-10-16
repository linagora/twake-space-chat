import { useQuery, type UseQueryResult } from '@tanstack/react-query'
import { type ReactElement } from 'react'

import { type LinkPreview as Preview } from '@/application/ports/ChatRepository'
import { LinkPreviewCard } from '@/ds/LinkPreviewCard/LinkPreviewCard'

import { useChatApp } from './chatAppContext'
import { useMediaUrl } from './useMediaUrl'

/**
 * What the homeserver says of a web link: asked once per page and kept, so
 * hovering the link again, or listing it in the info, costs nothing.
 */
export function useLinkPreview(
  roomId: string,
  href: string
): UseQueryResult<Preview | null> {
  const { app, accountKey } = useChatApp()
  return useQuery({
    queryKey: ['link-preview', accountKey, roomId, href],
    staleTime: Infinity,
    queryFn: () => app.attachments.fetchLinkPreview(roomId, href)
  })
}

/** A web link as the homeserver previews it. */
export function LinkPreview({
  roomId,
  href
}: {
  roomId: string
  href: string
}): ReactElement {
  const { data, isPending } = useLinkPreview(roomId, href)
  const imageSrc = useMediaUrl(data?.imageMxc ?? null, 640)
  return (
    <LinkPreviewCard
      href={href}
      title={data?.title ?? null}
      description={data?.description ?? null}
      siteName={data?.siteName ?? null}
      imageSrc={imageSrc}
      isLoading={isPending}
    />
  )
}
