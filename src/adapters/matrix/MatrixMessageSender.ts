import {
  EventStatus,
  EventType,
  MatrixEvent,
  MatrixEventEvent,
  MsgType,
  RelationType,
  RoomEvent,
  type MatrixClient,
  type Room as ClientRoom
} from 'matrix-js-sdk'

import { wait } from '@/adapters/http'
import {
  type RoomRequestError,
  type SendAttachmentError,
  type OutgoingMessageOptions,
  type SendMessageError,
  type SendMessageResult
} from '@/application/ports/ChatRepository'
import {
  type MessageSender,
  type SendUploadedError,
  type UploadAttachmentResult,
  type UploadedAttachment
} from '@/application/ports/MessageSender'
import { type AttachmentUpload, type UploadProgress } from '@/domain/attachment'
import { type Mention } from '@/domain/mention'
import { type Result } from '@/domain/result'

import { liveState } from './liveState'
import {
  buildCaptionEdit,
  readAttachment,
  sendUploadedContent,
  uploadAttachment
} from './matrixAttachments'
import { buildEditContent, newlyMentioned } from './mentionContent'
import { buildOutgoingContent } from './outgoingContent'
import { toCopiedContent, toForwardedContent } from './readMessages'
import { isRoomEncrypted } from './roomEncryption'
import { sendFailureReason } from './sendFailureReason'
import { markedSentByOwner } from './sentByOwner'
import { threadRootFor } from './threadRoot'

// How long a message sent just after a reload waits for its room to sync
const ROOM_SYNC_WAIT_MS = 10_000

/** What the user writes to a room: messages, replies, edits, reactions. */
function withCaption(
  content: Readonly<Record<string, unknown>>,
  caption: string | undefined,
  mentions: readonly Mention[] | undefined
): Readonly<Record<string, unknown>> {
  return caption ? buildCaptionEdit(content, caption, mentions) : content
}

export class MatrixMessageSender implements MessageSender {
  readonly #client: MatrixClient
  readonly #notify: () => void
  /**
   * Local id → server id of the messages sent from here: the screen may act
   * on a message with the id it had before the server confirmed it.
   */
  // ponytail: grows by one entry per message sent in the session
  readonly #serverIds = new Map<string, string>()
  /** The uploads going up, by the id the screen gave them. */
  readonly #uploads = new Map<string, AbortController>()

  readonly #isSupervised: boolean

  constructor(
    client: MatrixClient,
    notify: () => void,
    options: { isSupervised?: boolean } = {}
  ) {
    this.#client = client
    this.#notify = notify
    this.#isSupervised = options.isSupervised === true
  }

  /** Marks what the owner writes as a supervised bot account (D945). */
  #marked<T extends object>(content: T): T {
    return markedSentByOwner(content, this.#isSupervised)
  }

  recordServerId(localId: string, serverId: string): void {
    this.#serverIds.set(localId, serverId)
  }

  /**
   * The room, once sync has it with its state. Just after a reload the
   * screen shows it from the cache before sync brings it: what is sent then
   * waits for it a few seconds instead of failing.
   */
  async #roomWhenSynced(roomId: string): Promise<ClientRoom | null> {
    const isReady = (room: ClientRoom | null): room is ClientRoom =>
      room !== null &&
      (room.hasEncryptionStateEvent() || this.#isStateLoaded(room))
    for (let waited = 0; waited < ROOM_SYNC_WAIT_MS; waited += 250) {
      const room = this.#client.getRoom(roomId)
      if (isReady(room)) return room
      await wait(250)
    }
    return this.#client.getRoom(roomId)
  }

  async saveAttachment(
    roomId: string,
    file: AttachmentUpload,
    threadId: string | null,
    replyToId: string | null,
    onProgress?: (progress: UploadProgress) => void,
    uploadId?: string
  ): Promise<Result<SendAttachmentError>> {
    const result = await this.uploadAttachment(
      roomId,
      file,
      onProgress,
      uploadId
    )
    if (!result.ok) return result
    try {
      await sendUploadedContent(
        this.#client,
        roomId,
        this.#marked(
          withCaption(
            result.uploaded.content,
            file.caption,
            file.captionMentions
          )
        ),
        threadId,
        // A quoted message still on its way has a local id
        replyToId ? await this.sentEventId(roomId, replyToId) : null
      )
    } catch (error) {
      return { ok: false, error: sendFailureReason(error) }
    }
    return { ok: true }
  }

  async uploadAttachment(
    roomId: string,
    file: AttachmentUpload,
    onProgress?: (progress: UploadProgress) => void,
    uploadId?: string
  ): Promise<UploadAttachmentResult> {
    const room = await this.#roomWhenSynced(roomId)
    if (!room) return { ok: false, error: 'room_not_found' }
    if (!room.hasEncryptionStateEvent() && !this.#isStateLoaded(room)) {
      return { ok: false, error: 'room_not_ready' }
    }
    const abortController = new AbortController()
    if (uploadId) this.#uploads.set(uploadId, abortController)
    try {
      const isEncrypted = await isRoomEncrypted(this.#client, roomId)
      const content = await uploadAttachment(
        this.#client,
        { ...file, caption: undefined, captionMentions: undefined },
        isEncrypted,
        onProgress,
        abortController
      )
      const { name, mimeType } = file
      return {
        ok: true,
        uploaded: {
          name,
          mimeType,
          isEncrypted,
          content
        }
      }
    } catch (error) {
      return {
        ok: false,
        error: abortController.signal.aborted
          ? 'cancelled'
          : sendFailureReason(error)
      }
    } finally {
      if (uploadId) this.#uploads.delete(uploadId)
    }
  }

  async sendUploaded(
    roomId: string,
    uploaded: readonly UploadedAttachment[],
    threadId: string | null,
    replyToId: string | null
  ): Promise<Result<SendUploadedError>> {
    // A file uploaded in the clear must never go out in a room now encrypted
    const isEncrypted = await isRoomEncrypted(this.#client, roomId)
    if (uploaded.some(file => file.isEncrypted !== isEncrypted)) {
      return { ok: false, error: 'room_encryption_changed' }
    }
    const replyTo = replyToId ? await this.sentEventId(roomId, replyToId) : null
    return this.#send(roomId, async () => {
      for (const [index, file] of uploaded.entries()) {
        await sendUploadedContent(
          this.#client,
          roomId,
          this.#marked(
            index === uploaded.length - 1
              ? withCaption(file.content, file.caption, file.captionMentions)
              : file.content
          ),
          threadId,
          index === 0 ? replyTo : null
        )
      }
    })
  }

  cancelAttachment(uploadId: string): Promise<void> {
    this.#uploads.get(uploadId)?.abort()
    return Promise.resolve()
  }

  #isStateLoaded(room: ClientRoom): boolean {
    const create = liveState(room)?.getStateEvents('m.room.create', '')
    return create !== null && create !== undefined
  }

  /** Sends an event once the room can tell whether it is encrypted. */
  async #send(
    roomId: string,
    send: () => Promise<unknown>
  ): Promise<Result<SendMessageError>> {
    const room = await this.#roomWhenSynced(roomId)
    if (!room) return { ok: false, error: 'room_not_found' }
    // A room appears before its state: sending now would go out in clear text
    // in a room that turns out to be encrypted
    if (!room.hasEncryptionStateEvent() && !this.#isStateLoaded(room)) {
      return { ok: false, error: 'room_not_ready' }
    }
    try {
      await send()
    } catch (error) {
      return { ok: false, error: sendFailureReason(error) }
    }
    return { ok: true }
  }

  async saveMessage(
    roomId: string,
    text: string,
    options: OutgoingMessageOptions = {}
  ): Promise<SendMessageResult> {
    // Chosen here, to find the message the timeline keeps if it fails
    const txnId = this.#client.makeTxnId()
    const result = await this.saveMessageWithId(roomId, text, options, txnId)
    if (result.ok) return result
    const unsent = this.#client.getRoom(roomId)?.getEventForTxnId(txnId)
    const unsentId =
      unsent?.status === EventStatus.NOT_SENT ? unsent.getId() : undefined
    return unsentId ? { ...result, unsentId } : result
  }

  /**
   * Sends a message as `saveMessage` does and gives its server id: the
   * pointer of a meeting in an encrypted room (MatrixRoomMeetings).
   */
  async saveMessageWithId(
    roomId: string,
    text: string,
    options: OutgoingMessageOptions = {},
    txnId = this.#client.makeTxnId()
  ): Promise<
    { ok: true; eventId: string } | { ok: false; error: SendMessageError }
  > {
    let eventId = ''
    const result = await this.#send(roomId, async () => {
      ;({ event_id: eventId } = await this.#client.sendMessage(
        roomId,
        this.#marked(
          buildOutgoingContent(this.#client, roomId, text, options)
        ) as never,
        txnId
      ))
    })
    return result.ok ? { ok: true, eventId } : result
  }

  /**
   * The server id of a message: a message just sent from here has a local id
   * until the server confirms it, and a relation to that id would fail.
   */
  sentEventId(roomId: string, eventId: string): Promise<string> {
    const serverId = this.#serverIds.get(eventId)
    if (serverId) return Promise.resolve(serverId)
    const event = this.#client.getRoom(roomId)?.findEventById(eventId)
    if (!event) return Promise.resolve(eventId)
    // Sent: the server id is already there
    if (!event.status || event.status === EventStatus.SENT) {
      return Promise.resolve(event.getId() ?? eventId)
    }
    return new Promise((resolve, reject) => {
      event.once(MatrixEventEvent.LocalEventIdReplaced, () => {
        resolve(event.getId() ?? eventId)
      })
      event.on(MatrixEventEvent.Status, (_event, status) => {
        if (
          status === EventStatus.NOT_SENT ||
          status === EventStatus.CANCELLED
        ) {
          reject(new Error('The message was not sent'))
        }
      })
    })
  }

  /** A message of this session that the server refused or never got. */
  #failedEvent(
    roomId: string,
    messageId: string
  ): { room: ClientRoom; event: MatrixEvent } | null {
    const room = this.#client.getRoom(roomId)
    const event = room?.findEventById(messageId)
    return room && event?.status === EventStatus.NOT_SENT
      ? { room, event }
      : null
  }

  async saveResend(
    roomId: string,
    messageId: string
  ): Promise<Result<SendMessageError>> {
    const failed = this.#failedEvent(roomId, messageId)
    if (!failed) return { ok: false, error: 'room_not_found' }
    try {
      await this.#client.resendEvent(failed.event, failed.room)
    } catch (error) {
      return { ok: false, error: sendFailureReason(error) }
    }
    return { ok: true }
  }

  saveDiscard(
    roomId: string,
    messageId: string
  ): Promise<Result<SendMessageError>> {
    const failed = this.#failedEvent(roomId, messageId)
    if (!failed) return Promise.resolve({ ok: false, error: 'room_not_found' })
    this.#client.cancelPendingEvent(failed.event)
    this.#notify()
    return Promise.resolve({ ok: true })
  }

  saveEdit(
    roomId: string,
    messageId: string,
    text: string,
    mentions: readonly Mention[] = []
  ): Promise<Result<SendMessageError>> {
    const original = this.#client.getRoom(roomId)?.findEventById(messageId)
    if (original && readAttachment(original)) {
      const content = buildCaptionEdit(original.getContent(), text, mentions)
      return this.#send(roomId, async () =>
        this.#client.sendMessage(
          roomId,
          this.#marked({
            msgtype: content.msgtype,
            // What clients without edits show
            body: `* ${String(content.body)}`,
            // Only who the message did not name yet is told
            'm.mentions': newlyMentioned(
              original.getContent()['m.mentions'] ?? {},
              content['m.mentions'] ?? {}
            ),
            'm.new_content': content,
            'm.relates_to': {
              rel_type: RelationType.Replace,
              event_id: await this.sentEventId(roomId, messageId)
            }
          }) as never
        )
      )
    }
    // The correction is formatted as a new message is (Markdown), and stays
    // an action of the sender (`/me`) when it was one
    const edit = buildEditContent(
      text,
      original?.getContent(),
      mentions,
      original?.getContent().msgtype === MsgType.Emote
    )
    return this.#send(roomId, async () =>
      this.#client.sendMessage(
        roomId,
        this.#marked({
          ...edit,
          'm.relates_to': {
            rel_type: RelationType.Replace,
            event_id: await this.sentEventId(roomId, messageId)
          }
        }) as never
      )
    )
  }

  saveReaction(
    roomId: string,
    messageId: string,
    key: string
  ): Promise<Result<SendMessageError>> {
    return this.#send(roomId, async () =>
      this.#client.sendEvent(
        roomId,
        EventType.Reaction,
        this.#marked({
          'm.relates_to': {
            rel_type: RelationType.Annotation,
            event_id: await this.sentEventId(roomId, messageId),
            key
          }
        })
      )
    )
  }

  async saveRedaction(
    roomId: string,
    eventId: string,
    reason?: string
  ): Promise<Result<RoomRequestError>> {
    const room = this.#client.getRoom(roomId)
    if (!room) {
      return { ok: false, error: 'room_not_found' }
    }
    // Shown as deleted at once: the SDK echoes a redaction locally only with
    // a pending list, which the app does not keep
    const id = await this.sentEventId(roomId, eventId)
    const target = room.findEventById(id)
    const echo = new MatrixEvent({
      type: EventType.RoomRedaction,
      room_id: roomId,
      redacts: id,
      content: reason ? { reason } : {}
    })
    if (target && !target.isRedacted()) {
      target.markLocallyRedacted(echo)
      room.emit(RoomEvent.Redaction, echo, room, target.threadRootId)
    }
    try {
      await this.#client.redactEvent(
        roomId,
        id,
        undefined,
        reason ? { reason } : undefined
      )
    } catch {
      // Only our own echo: unmark clears a real redaction too
      if (target?.localRedactionEvent() === echo) {
        target.unmarkLocallyRedacted()
        room.emit(RoomEvent.RedactionCancelled, echo, room)
      }
      return { ok: false, error: 'request_failed' }
    }
    return { ok: true }
  }

  async saveReport(
    roomId: string,
    messageId: string,
    reason: string
  ): Promise<Result<RoomRequestError>> {
    if (!this.#client.getRoom(roomId)) {
      return { ok: false, error: 'room_not_found' }
    }
    try {
      // -100: the most offensive score; the spec keeps it for older servers
      await this.#client.reportEvent(
        roomId,
        await this.sentEventId(roomId, messageId),
        -100,
        reason
      )
    } catch {
      return { ok: false, error: 'request_failed' }
    }
    return { ok: true }
  }

  saveForward(
    fromRoomId: string,
    messageId: string,
    toRoomId: string
  ): Promise<Result<SendMessageError>> {
    const event = this.#client.getRoom(fromRoomId)?.findEventById(messageId)
    if (!event) return Promise.resolve({ ok: false, error: 'room_not_found' })
    return this.#send(toRoomId, () =>
      this.#client.sendMessage(
        toRoomId,
        // Any content of a message goes as it came
        this.#marked(toForwardedContent(event.getContent())) as never
      )
    )
  }

  saveThreadReply(
    roomId: string,
    threadId: string,
    text: string,
    options: OutgoingMessageOptions = {}
  ): Promise<Result<SendMessageError>> {
    return this.#send(roomId, async () => {
      const replyToId = options.replyToId
        ? await this.sentEventId(roomId, options.replyToId)
        : undefined
      return this.#sendInThread(
        roomId,
        threadId,
        this.#marked(
          buildOutgoingContent(this.#client, roomId, text, {
            ...options,
            replyToId
          })
        ),
        this.#client.makeTxnId()
      )
    })
  }

  /** The SDK adds the m.thread relation (with its reply fallback). */
  #sendInThread(
    roomId: string,
    threadId: string,
    content: Record<string, unknown>,
    txnId: string
  ): Promise<unknown> {
    const sent = this.#client.sendMessage(
      roomId,
      threadId,
      content as never,
      txnId
    )
    // The SDK puts the echo of a reply in no timeline (only the room's
    // pending list, which it keeps empty here): the thread shows it from
    // now on, not once the server answered
    const room = this.#client.getRoom(roomId)
    const echo = room?.getEventForTxnId(txnId)
    if (echo) room?.getThread(threadId)?.addEvent(echo, false)
    return sent
  }

  /** Takes the echo of a refused copy out of the room and of its thread. */
  #discardCopy(room: ClientRoom, threadId: string, txnId: string): void {
    const unsent = room.getEventForTxnId(txnId)
    if (unsent?.status !== EventStatus.NOT_SENT) return
    this.#client.cancelPendingEvent(unsent)
    // cancelPendingEvent cleans the room's timelines, not the thread's
    room.getThread(threadId)?.timelineSet.removeEvent(unsent.getId() ?? '')
  }

  async saveCopyToThread(
    roomId: string,
    messageId: string,
    chosenThreadId?: string
  ): Promise<
    | { ok: true; threadId: string }
    | { ok: false; error: SendMessageError | 'cannot_thread' }
  > {
    const room = this.#client.getRoom(roomId)
    const event = room?.findEventById(messageId)
    if (!room || !event) return { ok: false, error: 'room_not_found' }
    const quotedId = event.replyEventId
    const threadId =
      chosenThreadId ??
      (quotedId && (await threadRootFor(this.#client, room, quotedId)))
    if (!threadId) return { ok: false, error: 'cannot_thread' }
    const txnId = this.#client.makeTxnId()
    const result = await this.#send(roomId, () =>
      this.#sendInThread(
        roomId,
        threadId,
        this.#marked(
          toCopiedContent(event.getContent(), event.replyEventId !== undefined)
        ),
        txnId
      )
    )
    if (result.ok) return { ok: true, threadId }
    // Nothing is left to retry: the user acts again from the message
    this.#discardCopy(room, threadId, txnId)
    return result
  }
}
