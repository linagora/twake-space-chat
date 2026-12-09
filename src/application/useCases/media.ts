import {
  type ChatRepository,
  type LinkPreview,
  type MediaContent,
  type MediaMethod
} from '@/application/ports/ChatRepository'

export type FetchMedia = (
  mxcUrl: string,
  size?: number,
  method?: MediaMethod
) => Promise<MediaContent | null>

/** A picture of the server (avatar, thumbnail); not a user action. */
export function makeFetchMedia(deps: {
  chatRepository: Pick<ChatRepository, 'fetchMedia'>
}): FetchMedia {
  return (mxcUrl, size, method) =>
    deps.chatRepository.fetchMedia(mxcUrl, size, method)
}

export type FetchLinkPreview = (
  roomId: string,
  url: string
) => Promise<LinkPreview | null>

/**
 * The preview of a link under the pointer; not a user action. Never asked for
 * an encrypted room: the homeserver would learn the link.
 */
export function makeFetchLinkPreview(deps: {
  chatRepository: Pick<ChatRepository, 'fetchLinkPreview'>
}): FetchLinkPreview {
  return (roomId, url) => deps.chatRepository.fetchLinkPreview(roomId, url)
}
