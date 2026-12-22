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

export type SendAttachmentUseCaseError = 'empty_file' | SendAttachmentError

export type SendAttachmentResult =
  | Result<Exclude<SendAttachmentUseCaseError, 'too_large'>>
  | { ok: false; error: 'too_large'; maxSize: number | null }

export interface SendAttachmentOptions {
  input: InputMethod
  threadId?: string | null
  replyToId?: string | null
  onProgress?: (progress: UploadProgress) => void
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

function refuseSize(
  file: AttachmentUpload,
  maxSize: number | null
): SendAttachmentFailure | null {
  if (file.data.length === 0) return { ok: false, error: 'empty_file' }
  if (maxSize !== null && file.data.length > maxSize)
    return { ok: false, error: 'too_large', maxSize }
  return null
}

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

export type UploadedFile = UploadedAttachment & { input: InputMethod }

type SendAttachmentFailure = Exclude<SendAttachmentResult, { ok: true }>

export type UploadAttachmentResult =
  { ok: true; uploaded: UploadedFile } | SendAttachmentFailure

export type UploadAttachment = (
  roomId: string,
  file: AttachmentUpload,
  options: Pick<SendAttachmentOptions, 'input' | 'onProgress' | 'uploadId'>
) => Promise<UploadAttachmentResult>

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
    caption?: string
    mentions?: readonly Mention[]
  }
) => Promise<Result<SendUploadedError>>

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

export function makeFetchAttachmentStreamUrl(deps: {
  chatRepository: Pick<ChatRepository, 'fetchAttachmentStreamUrl'>
}): FetchAttachmentStreamUrl {
  return (roomId, messageId, thumbnail) =>
    deps.chatRepository.fetchAttachmentStreamUrl(roomId, messageId, thumbnail)
}

export type FetchMediaAuth = () => Promise<MediaAuth | null>

export function makeFetchMediaAuth(deps: {
  chatRepository: Pick<ChatRepository, 'fetchMediaAuth'>
}): FetchMediaAuth {
  return () => deps.chatRepository.fetchMediaAuth()
}

export type FetchSharedContent = (roomId: string) => Promise<SharedContent>

export function makeFetchSharedContent(deps: {
  timelines: Pick<Timelines, 'fetchRoomMessages'>
}): FetchSharedContent {
  return async roomId =>
    computeSharedContent(await deps.timelines.fetchRoomMessages(roomId))
}
