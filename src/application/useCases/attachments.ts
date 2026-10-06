import { type InputMethod } from '@/application/analytics/events'
import { type Analytics } from '@/application/ports/Analytics'
import {
  type AttachmentContentResult,
  type ChatRepository,
  type SendAttachmentError
} from '@/application/ports/ChatRepository'
import {
  computeAttachmentKind,
  computeSharedContent,
  type AttachmentUpload,
  type SharedContent,
  type UploadProgress
} from '@/domain/attachment'
import { type Result } from '@/domain/result'

/** `too_large`: over the limit of the homeserver, refused before the upload. */
export type SendAttachmentUseCaseError =
  'empty_file' | 'too_large' | SendAttachmentError

export type SendAttachment = (
  roomId: string,
  file: AttachmentUpload,
  input: InputMethod,
  threadId?: string | null,
  onProgress?: (progress: UploadProgress) => void
) => Promise<Result<SendAttachmentUseCaseError>>

export function makeSendAttachment(deps: {
  chatRepository: ChatRepository
  analytics: Analytics
}): SendAttachment {
  const { chatRepository, analytics } = deps

  return async (roomId, file, input, threadId = null, onProgress) => {
    // Kind only: a file name is personal data
    const kind = computeAttachmentKind(file.mimeType)
    analytics.track({
      name: 'attachment_sent',
      roomId,
      kind,
      hasCaption: Boolean(file.caption),
      input
    })

    const maxSize = await chatRepository.fetchMaxUploadSize()
    const result: Result<SendAttachmentUseCaseError> =
      file.data.length === 0
        ? { ok: false, error: 'empty_file' }
        : maxSize !== null && file.data.length > maxSize
          ? { ok: false, error: 'too_large' }
          : await chatRepository.saveAttachment(
              roomId,
              file,
              threadId,
              onProgress
            )

    analytics.track(
      result.ok
        ? { name: 'attachment_send_succeeded', roomId, kind }
        : { name: 'attachment_send_failed', roomId, errorCode: result.error }
    )
    return result
  }
}

export type OpenAttachment = (
  roomId: string,
  messageId: string,
  input: InputMethod
) => Promise<AttachmentContentResult>

/** The user opens or downloads the file of a message. */
export function makeOpenAttachment(deps: {
  chatRepository: ChatRepository
  analytics: Analytics
}): OpenAttachment {
  const { chatRepository, analytics } = deps

  return async (roomId, messageId, input) => {
    analytics.track({ name: 'attachment_opened', roomId, input })
    const result = await chatRepository.fetchAttachmentContent(
      roomId,
      messageId
    )
    if (!result.ok) {
      analytics.track({
        name: 'attachment_open_failed',
        roomId,
        errorCode: result.error
      })
    }
    return result
  }
}

export type FetchAttachmentPreview = (
  roomId: string,
  messageId: string
) => Promise<AttachmentContentResult>

/**
 * The bytes of an image shown in the timeline. Not tracked: the screen loads
 * it by itself, the user did nothing (opening it is `openAttachment`).
 */
export function makeFetchAttachmentPreview(deps: {
  chatRepository: ChatRepository
}): FetchAttachmentPreview {
  return (roomId, messageId) =>
    deps.chatRepository.fetchAttachmentContent(roomId, messageId)
}

export type FetchSharedContent = (roomId: string) => Promise<SharedContent>

/** The Media, Links and Files tabs of the info panel. */
export function makeFetchSharedContent(deps: {
  chatRepository: ChatRepository
}): FetchSharedContent {
  return async roomId =>
    computeSharedContent(await deps.chatRepository.fetchRoomMessages(roomId))
}
