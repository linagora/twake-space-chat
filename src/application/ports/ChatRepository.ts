import {
  type ActivityMention,
  type ActivityReaction,
  type ActivityThread
} from '@/domain/activity'
import { type AttachmentUpload, type UploadProgress } from '@/domain/attachment'
import { type BotCommand } from '@/domain/botCommand'
import { type Mention } from '@/domain/mention'
import {
  type Message,
  type MessageReader,
  type MessageVersion,
  type RoomInfo,
  type RoomPins
} from '@/domain/message'
import {
  type IncomingNotice,
  type NotificationLevel,
  type NotificationSettings
} from '@/domain/notifications'
import {
  type ReceiptTarget,
  type RoomFlags,
  type RoomReadState,
  type RoomTag
} from '@/domain/readState'
import { type Result } from '@/domain/result'
import { type Room } from '@/domain/room'
import { type RoomPreview } from '@/domain/roomPreview'
import { type SavedMessage } from '@/domain/savedMessages'
import { type ThreadResolution, type ThreadSummary } from '@/domain/thread'
import { type ThreadFollow, type ThreadPref } from '@/domain/threadFollow'

export type SaveReadReceiptsError = 'event_not_found' | 'request_failed'

export type FetchOlderMessagesError = 'room_not_found' | 'request_failed'

/** `room_not_ready`: the state of the room (encryption) has not arrived yet. */
export type SendAttachmentError =
  'room_not_found' | 'room_not_ready' | 'request_failed'

export type AttachmentContentResult =
  | { ok: true; data: Uint8Array }
  | { ok: false; error: 'not_found' | 'request_failed' }

export type RoomRequestError = 'room_not_found' | 'request_failed'

export type SendMessageError =
  | 'room_not_found'
  | 'room_not_ready'
  | 'request_failed'
  /** Over the size of an event the server takes (65 KB in Synapse). */
  | 'too_large'

/**
 * A message sent, or why not. `unsentId`: the message the timeline keeps
 * as not sent, to send again (`saveResend`); absent when it keeps none.
 */
export type SendMessageResult =
  { ok: true } | { ok: false; error: SendMessageError; unsentId?: string }

export interface RoomListItem {
  room: Room
  /** Epoch milliseconds of the last event the client holds, 0 if none. */
  lastActivityAt: number
  /** The last message of the main timeline the client holds, if any. */
  lastMessage: RoomPreview | null
}

/** `initial`: the first sync has not answered yet, lists are not complete. */
export type SyncState = 'initial' | 'ready'

export interface MediaContent {
  data: Uint8Array
  mimeType: string
}

/** What the homeserver read of a web page (its Open Graph tags). */
export interface LinkPreview {
  title: string | null
  description: string | null
  siteName: string | null
  /** The picture of the page, kept by the homeserver (`mxc://`). */
  imageMxc: string | null
}

/** What goes out with the text of a message. */
export interface OutgoingMessageOptions {
  /** The message this one answers, quoted by the clients. */
  replyToId?: string | null
  /** The people named in the text, notified even in a muted room. */
  mentions?: readonly Mention[]
  /** The bot command the text is, named for the bot (MSC4332). */
  command?: BotCommand | null
  /** `/me`: an action of the sender (`m.emote`). */
  isEmote?: boolean
}

export interface ChatRepository {
  /** The root of a thread then its replies, oldest first; null if unknown. */
  fetchThreadMessages(
    roomId: string,
    threadId: string
  ): Promise<readonly Message[] | null>
  saveThreadReply(
    roomId: string,
    threadId: string,
    text: string,
    options?: Omit<OutgoingMessageOptions, 'replyToId'>
  ): Promise<Result<SendMessageError>>
  /** A picture (`mxc://`) at about this size, null when unavailable. */
  fetchMedia(mxcUrl: string, size: number): Promise<MediaContent | null>
  /**
   * A web page as the homeserver previews it: the browser never calls the
   * site. Null when the server has no preview (off, unreachable, empty).
   */
  fetchLinkPreview(url: string): Promise<LinkPreview | null>
  fetchSyncState(): Promise<SyncState>
  /**
   * The room the user looks at: synced in full even when it is outside the
   * window of the room list.
   */
  saveOpenRoom(roomId: string): Promise<void>
  /** Widens the window of the room list; false when every room is in it. */
  saveMoreRooms(): Promise<boolean>
  /** Every room the user is in, spaces and direct rooms included. */
  fetchRoomList(): Promise<readonly RoomListItem[]>
  /**
   * Calls the listener after any change of what the repository serves (new
   * message, read state, thread, room). The listener refetches what it shows.
   * Returns the function that stops listening.
   */
  subscribe(listener: () => void): () => void
  /**
   * Calls the listener for each message of others that arrives live, once
   * readable (decrypted), never for the history of the first sync.
   */
  subscribeToIncoming(listener: (notice: IncomingNotice) => void): () => void
  /** The messages of the main timeline, oldest first. */
  fetchRoomMessages(roomId: string): Promise<readonly Message[]>
  /** The server still holds messages older than the oldest one served. */
  fetchHasOlderMessages(roomId: string): Promise<boolean>
  /** Loads older messages into the main timeline; they come with `subscribe`. */
  saveOlderMessages(roomId: string): Promise<Result<FetchOlderMessagesError>>
  /**
   * Uploads the file, encrypted in an encrypted room, and sends it.
   * `threadId`: sent as a reply of that thread; null in the main timeline.
   * `onProgress`: called as the bytes go up.
   */
  saveAttachment(
    roomId: string,
    file: AttachmentUpload,
    threadId: string | null,
    onProgress?: (progress: UploadProgress) => void
  ): Promise<Result<SendAttachmentError>>
  /** The largest upload the homeserver accepts, in bytes; null if it does not say. */
  fetchMaxUploadSize(): Promise<number | null>
  /** The bytes of the file of a message, decrypted. */
  fetchAttachmentContent(
    roomId: string,
    messageId: string
  ): Promise<AttachmentContentResult>
  /** Writes the push rules of the room for this level. */
  saveNotificationLevel(
    roomId: string,
    level: NotificationLevel
  ): Promise<Result<RoomRequestError>>
  /** The defaults of the account for direct and group rooms. */
  fetchNotificationSettings(): Promise<NotificationSettings>
  saveNotificationSettings(
    settings: NotificationSettings
  ): Promise<Result<RoomRequestError>>
  /** Read receipts sent as private (`m.read.private`): nobody sees them. */
  fetchPrivateReceipts(): Promise<boolean>
  savePrivateReceipts(isPrivate: boolean): Promise<Result<RoomRequestError>>
  fetchRoomInfo(roomId: string): Promise<RoomInfo | null>
  saveMessage(
    roomId: string,
    text: string,
    options?: OutgoingMessageOptions
  ): Promise<SendMessageResult>
  /** The commands the bots of the room announce (MSC4332). */
  fetchBotCommands(roomId: string): Promise<readonly BotCommand[]>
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
  /** Replaces the text of a message of the user. */
  saveEdit(
    roomId: string,
    messageId: string,
    text: string
  ): Promise<Result<SendMessageError>>
  saveReaction(
    roomId: string,
    messageId: string,
    key: string
  ): Promise<Result<SendMessageError>>
  /** The names of the others typing in the room now. */
  fetchTypingNames(roomId: string): Promise<readonly string[]>
  /**
   * Tells the others the user is typing, for `timeoutMs`, or stopped. Best
   * effort: a failure only loses the notice.
   */
  saveTyping(
    roomId: string,
    isTyping: boolean,
    timeoutMs: number
  ): Promise<void>
  /**
   * Deletes the content of a message or a reaction, for everyone: the one of
   * someone else when the power levels allow it, with an optional reason.
   */
  saveRedaction(
    roomId: string,
    eventId: string,
    reason?: string
  ): Promise<Result<RoomRequestError>>
  /** The rooms and sub-spaces that are direct children of the space. */
  fetchSpaceRooms(spaceId: string): Promise<readonly Room[]>
  fetchRoomReadState(roomId: string): Promise<RoomReadState | null>
  /** Muted, marked unread: unknown rooms have no flag. */
  fetchRoomFlags(roomId: string): Promise<RoomFlags>
  saveMarkedUnread(
    roomId: string,
    isMarkedUnread: boolean
  ): Promise<Result<RoomRequestError>>
  /** Files the room as a favourite or low priority (`m.tag`); null: neither. */
  saveRoomTag(
    roomId: string,
    tag: RoomTag | null
  ): Promise<Result<RoomRequestError>>
  /** The people whose messages the user hides (`m.ignored_user_list`). */
  fetchIgnoredUsers(): Promise<readonly string[]>
  /** Their messages are hidden, held ones included, until taken back. */
  saveIgnoredUser(
    userId: string,
    isIgnored: boolean
  ): Promise<Result<'request_failed'>>
  /** Reports a message to the administrators of the homeserver. */
  saveReport(
    roomId: string,
    messageId: string,
    reason: string
  ): Promise<Result<RoomRequestError>>
  /** Sends the text or file of a message, as it is, to another room. */
  saveForward(
    fromRoomId: string,
    messageId: string,
    toRoomId: string
  ): Promise<Result<SendMessageError>>
  fetchPins(roomId: string): Promise<RoomPins>
  /**
   * The messages the user saved (account data, ids only), newest first, each
   * with the message when the history held here has it (D59).
   */
  fetchSavedMessages(): Promise<readonly SavedMessage[]>
  saveSavedMessage(
    roomId: string,
    messageId: string,
    isSaved: boolean
  ): Promise<Result<RoomRequestError>>
  savePinned(
    roomId: string,
    messageId: string,
    isPinned: boolean
  ): Promise<Result<RoomRequestError>>
  /** Whether a thread is marked resolved, and whether the user may change it. */
  fetchThreadResolution(
    roomId: string,
    threadId: string
  ): Promise<ThreadResolution>
  saveThreadResolved(
    roomId: string,
    threadId: string,
    isResolved: boolean
  ): Promise<Result<RoomRequestError>>
  /** Whether the user follows a thread, and whether it is muted (D60). */
  fetchThreadFollow(roomId: string, threadId: string): Promise<ThreadFollow>
  saveThreadPref(
    roomId: string,
    threadId: string,
    pref: ThreadPref
  ): Promise<Result<RoomRequestError>>
  /** The first text of a message then each correction, oldest first. */
  fetchMessageVersions(
    roomId: string,
    messageId: string
  ): Promise<readonly MessageVersion[]>
  /** The others who have read the message, its author left out. */
  fetchMessageReaders(
    roomId: string,
    messageId: string
  ): Promise<readonly MessageReader[]>
  fetchRoomThreads(roomId: string): Promise<readonly ThreadSummary[]>
  /**
   * Across the rooms of the user, the messages of others that mention them
   * and every thread, from the history the client holds (decrypted, so it
   * works in encrypted rooms).
   */
  fetchActivity(): Promise<{
    mentions: readonly ActivityMention[]
    threads: readonly ActivityThread[]
    reactions: readonly ActivityReaction[]
  }>
  saveReadReceipts(
    roomId: string,
    targets: readonly ReceiptTarget[]
  ): Promise<Result<SaveReadReceiptsError>>
}
