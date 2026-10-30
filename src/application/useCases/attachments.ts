import { type InputMethod } from '@/application/analytics/events'
import { type Analytics } from '@/application/ports/Analytics'
import {
  type AttachmentContentResult,
  type MediaAuth,
  type ChatRepository,
  type SendAttachmentError
} from '@/application/ports/ChatRepository'
import { type MessageSender } from '@/application/ports/MessageSender'
import { type Timelines } from '@/application/ports/Timelines'
import {
  computeAttachmentKind,
  type AttachmentUpload,
  type UploadProgress
} from '@/domain/attachment'
import { keepPresentMentions } from '@/domain/mention'
import { type Result } from '@/domain/result'
import {
  computeSharedContent,
  type SharedContent
} from '@/domain/sharedContent'

import { tracked } from './tracked'

/** `too_large`: over the limit of the homeserver, refused before the upload. */
export type SendAttachmentUseCaseError =
  'empty_file' | 'too_large' | SendAttachmentError

export interface SendAttachmentOptions {
  input: InputMethod
  /** Sent in that thread; null in the main timeline. */
  threadId?: string | null
  /** Answers that message (quoted); null for none. */
  replyToId?: string | null
  onProgress?: (progress: UploadProgress) => void
  /** Names the upload, for `cancelAttachment`. */
  uploadId?: string
}

export type SendAttachment = (
  roomId: string,
  file: AttachmentUpload,
  options: SendAttachmentOptions
) => Promise<Result<SendAttachmentUseCaseError>>

export function makeSendAttachment(deps: {
  chatRepository: Pick<ChatRepository, 'fetchMaxUploadSize'>
  messageSender: Pick<MessageSender, 'saveAttachment'>
  analytics: Analytics
}): SendAttachment {
  const { chatRepository, messageSender, analytics } = deps

  return (
    roomId,
    file,
    { input, threadId = null, replyToId = null, onProgress, uploadId }
  ) => {
    // Kind only: a file name is personal data
    const kind = computeAttachmentKind(file.mimeType)
    return tracked(
      analytics,
      {
        name: 'attachment_sent',
        roomId,
        kind,
        hasCaption: Boolean(file.caption),
        input
      },
      async (): Promise<Result<SendAttachmentUseCaseError>> => {
        const maxSize = await chatRepository.fetchMaxUploadSize()
        return file.data.length === 0
          ? { ok: false, error: 'empty_file' }
          : maxSize !== null && file.data.length > maxSize
            ? { ok: false, error: 'too_large' }
            : messageSender.saveAttachment(
                roomId,
                file.captionMentions
                  ? {
                      ...file,
                      captionMentions: keepPresentMentions(
                        file.caption ?? '',
                        file.captionMentions
                      )
                    }
                  : file,
                threadId,
                replyToId,
                onProgress,
                uploadId
              )
      },
      errorCode => ({ name: 'attachment_send_failed', roomId, errorCode }),
      () => ({ name: 'attachment_send_succeeded', roomId, kind })
    )
  }
}

export type CancelAttachment = (uploadId: string) => Promise<void>

/**
 * Stops a file going up. Tracked by the screen with the rest of what the
 * user gives up (`attachment_discarded`).
 */
export function makeCancelAttachment(deps: {
  messageSender: Pick<MessageSender, 'cancelAttachment'>
}): CancelAttachment {
  return uploadId => deps.messageSender.cancelAttachment(uploadId)
}

export type OpenAttachment = (
  roomId: string,
  messageId: string,
  input: InputMethod
) => Promise<AttachmentContentResult>

/** The user opens or downloads the file of a message. */
export function makeOpenAttachment(deps: {
  chatRepository: Pick<ChatRepository, 'fetchAttachmentContent'>
  analytics: Analytics
}): OpenAttachment {
  const { chatRepository, analytics } = deps

  return (roomId, messageId, input) =>
    tracked(
      analytics,
      { name: 'attachment_opened', roomId, input },
      () => chatRepository.fetchAttachmentContent(roomId, messageId),
      errorCode => ({ name: 'attachment_open_failed', roomId, errorCode })
    )
}

export type FetchAttachmentPreview = (
  roomId: string,
  messageId: string,
  thumbnail?: boolean
) => Promise<AttachmentContentResult>

/**
 * The bytes of an image shown in the timeline. Not tracked: the screen loads
 * it by itself, the user did nothing (opening it is `openAttachment`).
 */
export function makeFetchAttachmentPreview(deps: {
  chatRepository: Pick<ChatRepository, 'fetchAttachmentContent'>
}): FetchAttachmentPreview {
  return (roomId, messageId, thumbnail) =>
    deps.chatRepository.fetchAttachmentContent(roomId, messageId, thumbnail)
}

export type FetchAttachmentStreamUrl = (
  roomId: string,
  messageId: string
) => Promise<string | null>

/** Where a video of an unencrypted room can be streamed from, or null. */
export function makeFetchAttachmentStreamUrl(deps: {
  chatRepository: Pick<ChatRepository, 'fetchAttachmentStreamUrl'>
}): FetchAttachmentStreamUrl {
  return (roomId, messageId) =>
    deps.chatRepository.fetchAttachmentStreamUrl(roomId, messageId)
}

export type FetchMediaAuth = () => Promise<MediaAuth | null>

/** What the media worker needs to stream: the homeserver and the token. */
export function makeFetchMediaAuth(deps: {
  chatRepository: Pick<ChatRepository, 'fetchMediaAuth'>
}): FetchMediaAuth {
  return () => deps.chatRepository.fetchMediaAuth()
}

export type FetchSharedContent = (roomId: string) => Promise<SharedContent>

/** The Media, Links and Files tabs of the info panel. */
export function makeFetchSharedContent(deps: {
  timelines: Pick<Timelines, 'fetchRoomMessages'>
}): FetchSharedContent {
  return async roomId =>
    computeSharedContent(await deps.timelines.fetchRoomMessages(roomId))
}
