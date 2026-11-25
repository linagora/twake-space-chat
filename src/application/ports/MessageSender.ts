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

/** Everything the user sends or does to a message: text, files, edits, reactions, forwards. */
export interface MessageSender {
  /**
   * Uploads the file, encrypted in an encrypted room, and sends it.
   * `threadId`: sent as a reply of that thread; null in the main timeline.
   * `replyToId`: the message it answers (quoted); null for none.
   * `onProgress`: called as the bytes go up.
   * `uploadId`: names the upload for `cancelAttachment`.
   */
  saveAttachment(
    roomId: string,
    file: AttachmentUpload,
    threadId: string | null,
    replyToId: string | null,
    onProgress?: (progress: UploadProgress) => void,
    uploadId?: string
  ): Promise<Result<SendAttachmentError>>
  /**
   * Stops that upload: its `saveAttachment` answers `cancelled`. Once the
   * bytes are up, the message goes out anyway.
   */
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
    options?: Omit<OutgoingMessageOptions, 'replyToId'>
  ): Promise<Result<SendMessageError>>
  /** Sends again a message of the user that failed. */
  saveResend(
    roomId: string,
    messageId: string
  ): Promise<Result<SendMessageError>>
  /** Drops a message of the user that failed: it was never sent. */
  saveDiscard(
    roomId: string,
    messageId: string
  ): Promise<Result<SendMessageError>>
  /**
   * Replaces the text of a message of the user. It keeps the mentions of the
   * original that the new text still holds, plus `mentions` picked meanwhile.
   */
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
  /**
   * Deletes the content of a message or a reaction, for everyone: the one of
   * someone else when the power levels allow it, with an optional reason.
   */
  saveRedaction(
    roomId: string,
    eventId: string,
    reason?: string
  ): Promise<Result<RoomRequestError>>
  /** Reports a message to the administrators of the homeserver. */
  saveReport(
    roomId: string,
    messageId: string,
    reason: string
  ): Promise<Result<RoomRequestError>>
  /**
   * Copies a message of the user, as it reads now (no quote, no mention, no
   * forward mark), at the end of the thread `threadId` when given, else of
   * the thread of the message it quotes (the root of its thread when that
   * message is in one). `cannot_thread`: no thread given and the quoted
   * message cannot root a thread, or cannot be found; nothing was sent.
   */
  saveCopyToThread(
    roomId: string,
    messageId: string,
    threadId?: string
  ): Promise<
    | { ok: true; threadId: string }
    | { ok: false; error: SendMessageError | 'cannot_thread' }
  >
  /** Sends the text or file of a message, as it is, to another room. */
  saveForward(
    fromRoomId: string,
    messageId: string,
    toRoomId: string
  ): Promise<Result<SendMessageError>>
}
