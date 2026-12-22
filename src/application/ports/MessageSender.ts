import { type AttachmentUpload, type UploadProgress } from '@/domain/attachment'
import { type Mention } from '@/domain/mention'
import { type Result } from '@/domain/result'

import {
  type OutgoingMessageOptions,
  type RoomRequestError,
  type SendAttachmentError,
  type SendMessageError,
  type SendMessageResult
} from './ChatRepository'

export interface UploadedAttachment {
  name: string
  mimeType: string
  caption?: string
  captionMentions?: readonly Mention[]
  isEncrypted: boolean
  content: Readonly<Record<string, unknown>>
}

export type UploadAttachmentResult =
  | { ok: true; uploaded: UploadedAttachment }
  | { ok: false; error: SendAttachmentError }

export type SendUploadedError = SendMessageError | 'room_encryption_changed'

export interface MessageSender {
  saveAttachment(
    roomId: string,
    file: AttachmentUpload,
    threadId: string | null,
    replyToId: string | null,
    onProgress?: (progress: UploadProgress) => void,
    uploadId?: string
  ): Promise<Result<SendAttachmentError>>
  uploadAttachment(
    roomId: string,
    file: AttachmentUpload,
    onProgress?: (progress: UploadProgress) => void,
    uploadId?: string
  ): Promise<UploadAttachmentResult>
  sendUploaded(
    roomId: string,
    uploaded: readonly UploadedAttachment[],
    threadId: string | null,
    replyToId: string | null
  ): Promise<Result<SendUploadedError>>
  cancelAttachment(uploadId: string): Promise<void>
  saveMessage(
    roomId: string,
    text: string,
    options?: OutgoingMessageOptions
  ): Promise<SendMessageResult>
  saveThreadReply(
    roomId: string,
    threadId: string,
    text: string,
    options?: OutgoingMessageOptions
  ): Promise<Result<SendMessageError>>
  saveResend(
    roomId: string,
    messageId: string
  ): Promise<Result<SendMessageError>>
  saveDiscard(
    roomId: string,
    messageId: string
  ): Promise<Result<SendMessageError>>
  saveEdit(
    roomId: string,
    messageId: string,
    text: string,
    mentions?: readonly Mention[]
  ): Promise<Result<SendMessageError>>
  saveReaction(
    roomId: string,
    messageId: string,
    key: string
  ): Promise<Result<SendMessageError>>
  saveRedaction(
    roomId: string,
    eventId: string,
    reason?: string
  ): Promise<Result<RoomRequestError>>
  saveReport(
    roomId: string,
    messageId: string,
    reason: string
  ): Promise<Result<RoomRequestError>>
  saveCopyToThread(
    roomId: string,
    messageId: string,
    threadId?: string
  ): Promise<
    | { ok: true; threadId: string }
    | { ok: false; error: SendMessageError | 'cannot_thread' }
  >
  saveForward(
    fromRoomId: string,
    messageId: string,
    toRoomId: string
  ): Promise<Result<SendMessageError>>
}
