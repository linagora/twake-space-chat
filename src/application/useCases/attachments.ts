import { type InputMethod } from '@/application/analytics/events'
import { type Analytics } from '@/application/ports/Analytics'
import {
  type AttachmentContentResult,
  type MediaAuth,
  type ChatRepository,
  type SendAttachmentError
} from '@/application/ports/ChatRepository'
import {
  type MessageSender,
  type SendUploadedError,
  type UploadedAttachment
} from '@/application/ports/MessageSender'
import { type Timelines } from '@/application/ports/Timelines'
import {
  computeAttachmentKind,
  type AttachmentUpload,
  type UploadProgress
} from '@/domain/attachment'
import { keepPresentMentions, type Mention } from '@/domain/mention'
import { type Result } from '@/domain/result'
import {
  computeSharedContent,
  type SharedContent
} from '@/domain/sharedContent'

import { tracked } from './tracked'

/** `too_large`: over the limit of the homeserver, refused before the upload. */
export type SendAttachmentUseCaseError = 'empty_file' | SendAttachmentError

/**
 * `too_large` carries `maxSize`, the limit of the media config (null when
 * the server does not tell it), also when the server itself refused.
 */
export type SendAttachmentResult =
  | Result<Exclude<SendAttachmentUseCaseError, 'too_large'>>
  | { ok: false; error: 'too_large'; maxSize: number | null }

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
) => Promise<SendAttachmentResult>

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
      async (): Promise<SendAttachmentResult> => {
        const maxSize = await chatRepository.fetchMaxUploadSize()
        const refused = refuseSize(file, maxSize)
        if (refused) return refused
        const saved = await messageSender.saveAttachment(
          roomId,
          withPresentMentions(file),
          threadId,
          replyToId,
          onProgress,
          uploadId
        )
        return saved.ok ? saved : withMaxSize(saved.error, maxSize)
      },
      errorCode => ({ name: 'attachment_send_failed', roomId, errorCode }),
      () => ({ name: 'attachment_send_succeeded', roomId, kind })
    )
  }
}

/** Refused before the upload: empty, or over the limit of the homeserver. */
function refuseSize(
  file: AttachmentUpload,
  maxSize: number | null
): SendAttachmentFailure | null {
  if (file.data.length === 0) return { ok: false, error: 'empty_file' }
  if (maxSize !== null && file.data.length > maxSize)
    return { ok: false, error: 'too_large', maxSize }
  return null
}

/** The caption keeps only the people it still names. */
function withPresentMentions(file: AttachmentUpload): AttachmentUpload {
  return file.captionMentions
    ? {
        ...file,
        captionMentions: keepPresentMentions(
          file.caption ?? '',
          file.captionMentions
        )
      }
    : file
}

function withMaxSize(
  error: SendAttachmentError,
  maxSize: number | null
): SendAttachmentFailure {
  return error === 'too_large'
    ? { ok: false, error: 'too_large', maxSize }
    : { ok: false, error }
}

/** A file of a gallery on the server, with how the user sent it. */
export type UploadedFile = UploadedAttachment & { input: InputMethod }

type SendAttachmentFailure = Exclude<SendAttachmentResult, { ok: true }>

export type UploadAttachmentResult =
  { ok: true; uploaded: UploadedFile } | SendAttachmentFailure

export type UploadAttachment = (
  roomId: string,
  file: AttachmentUpload,
  options: Pick<SendAttachmentOptions, 'input' | 'onProgress' | 'uploadId'>
) => Promise<UploadAttachmentResult>

/**
 * Puts a file of a gallery on the server and sends nothing (D89, D940):
 * `sendUploadedAttachments` sends the gallery once every file is up. Its
 * failure is tracked here, its sending there.
 */
export function makeUploadAttachment(deps: {
  chatRepository: Pick<ChatRepository, 'fetchMaxUploadSize'>
  messageSender: Pick<MessageSender, 'uploadAttachment'>
  analytics: Analytics
}): UploadAttachment {
  const { chatRepository, messageSender, analytics } = deps

  const upload = async (
    roomId: string,
    file: AttachmentUpload,
    { input, onProgress, uploadId }: Parameters<UploadAttachment>[2]
  ): Promise<UploadAttachmentResult> => {
    const maxSize = await chatRepository.fetchMaxUploadSize()
    const refused = refuseSize(file, maxSize)
    if (refused) return refused
    const { caption: _caption, captionMentions: _mentions, ...bare } = file
    const result = await messageSender.uploadAttachment(
      roomId,
      bare,
      onProgress,
      uploadId
    )
    return result.ok
      ? { ok: true, uploaded: { ...result.uploaded, input } }
      : withMaxSize(result.error, maxSize)
  }

  return async (roomId, file, options) => {
    const result = await upload(roomId, file, options)
    if (!result.ok) {
      analytics.track({
        name: 'attachment_send_failed',
        roomId,
        errorCode: result.error
      })
    }
    return result
  }
}

export type SendUploadedAttachments = (
  roomId: string,
  files: readonly UploadedFile[],
  options: Pick<SendAttachmentOptions, 'threadId' | 'replyToId'> & {
    /** Goes with the last file of the list, with the mentions it still names. */
    caption?: string
    mentions?: readonly Mention[]
  }
) => Promise<Result<SendUploadedError>>

/**
 * Sends the files of a gallery once all are up, back to back, in order; only
 * the first answers `replyToId`. `room_encryption_changed`: the screen
 * uploads them again.
 */
export function makeSendUploadedAttachments(deps: {
  messageSender: Pick<MessageSender, 'sendUploaded'>
  analytics: Analytics
}): SendUploadedAttachments {
  const { messageSender, analytics } = deps

  return async (
    roomId,
    gallery,
    { threadId = null, replyToId = null, caption, mentions = [] }
  ) => {
    const files = gallery.map((file, index) =>
      caption && index === gallery.length - 1
        ? {
            ...file,
            caption,
            captionMentions: keepPresentMentions(caption, mentions)
          }
        : file
    )
    // Kind only: a file name is personal data
    const kinds = files.map(({ mimeType, caption, input }) => {
      const kind = computeAttachmentKind(mimeType)
      analytics.track({
        name: 'attachment_sent',
        roomId,
        kind,
        hasCaption: Boolean(caption),
        input
      })
      return kind
    })
    const result = await messageSender.sendUploaded(
      roomId,
      files.map(({ input: _input, ...uploaded }) => uploaded),
      threadId,
      replyToId
    )
    for (const kind of kinds) {
      analytics.track(
        result.ok
          ? { name: 'attachment_send_succeeded', roomId, kind }
          : { name: 'attachment_send_failed', roomId, errorCode: result.error }
      )
    }
    return result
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
  messageId: string,
  thumbnail?: boolean
) => Promise<string | null>

/** Where a video of an unencrypted room can be streamed from, or null. */
export function makeFetchAttachmentStreamUrl(deps: {
  chatRepository: Pick<ChatRepository, 'fetchAttachmentStreamUrl'>
}): FetchAttachmentStreamUrl {
  return (roomId, messageId, thumbnail) =>
    deps.chatRepository.fetchAttachmentStreamUrl(roomId, messageId, thumbnail)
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
