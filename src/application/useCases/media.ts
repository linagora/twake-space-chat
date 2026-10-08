import {
  type ChatRepository,
  type LinkPreview,
  type MediaContent
} from '@/application/ports/ChatRepository'

export type FetchMedia = (
  mxcUrl: string,
  size: number
) => Promise<MediaContent | null>

/** A picture of the server (avatar, thumbnail); not a user action. */
export function makeFetchMedia(deps: {
  chatRepository: Pick<ChatRepository, 'fetchMedia'>
}): FetchMedia {
  return (mxcUrl, size) => deps.chatRepository.fetchMedia(mxcUrl, size)
}

export type FetchLinkPreview = (url: string) => Promise<LinkPreview | null>

/** The preview of a link under the pointer; not a user action. */
export function makeFetchLinkPreview(deps: {
  chatRepository: Pick<ChatRepository, 'fetchLinkPreview'>
}): FetchLinkPreview {
  return url => deps.chatRepository.fetchLinkPreview(url)
}
