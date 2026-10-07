import { useQuery } from '@tanstack/react-query'
import { type ReactElement } from 'react'

import { LinkPreviewCard } from '@/ds/LinkPreviewCard/LinkPreviewCard'

import { useChatApp } from './chatAppContext'
import { useMediaUrl } from './useMediaUrl'

/**
 * A web link as the homeserver previews it: asked once per page and kept, so
 * hovering the link again costs nothing.
 */
export function LinkPreview({ href }: { href: string }): ReactElement {
  const { app, accountKey } = useChatApp()
  const { data, isPending } = useQuery({
    queryKey: ['link-preview', accountKey, href],
    staleTime: Infinity,
    queryFn: () => app.fetchLinkPreview(href)
  })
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
