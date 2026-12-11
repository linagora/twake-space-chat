import {
  type ActivityMention,
  type ActivityMissedCall,
  type ActivityReaction,
  type ActivityThread
} from '@/domain/activity'
import { type BotCommand } from '@/domain/botCommand'
import { type AnnouncedMeeting } from '@/domain/meeting'
import { type Mention } from '@/domain/mention'
import { type LinkedMessage, type RoomPins } from '@/domain/message'
import { type IncomingNotice } from '@/domain/notifications'
import { type ReceiptTarget } from '@/domain/readState'
import { type Result } from '@/domain/result'
import { type Room } from '@/domain/room'
import { type RoomMeetings } from '@/domain/roomMeetings'
import { type RoomPreview, type RoomReaction } from '@/domain/roomPreview'
import { type ThreadSummary } from '@/domain/thread'

export type SaveReadReceiptsError = 'event_not_found' | 'request_failed'

export type FetchOlderMessagesError = 'room_not_found' | 'request_failed'

/** `room_not_ready`: the state of the room (encryption) has not arrived yet. */
/** `cancelled`: the user stopped the upload, nothing was sent. */
/** `too_large`: the server (or a proxy before it) refused the size. */
export type SendAttachmentError =
  | 'room_not_found'
  | 'room_not_ready'
  | 'request_failed'
  /** The server could not be reached. */
  | 'connection_failed'
  /** The browser failed before any request (storage wiped, crypto down). */
  | 'local_failure'
  | 'cancelled'
  | 'too_large'

export type AttachmentContentResult =
  | { ok: true; data: Uint8Array }
  | { ok: false; error: 'not_found' | 'request_failed' }

export type RoomRequestError = 'room_not_found' | 'request_failed'

export type SendMessageError =
  | 'room_not_found'
  | 'room_not_ready'
  | 'request_failed'
  /** The server could not be reached. */
  | 'connection_failed'
  /** The browser failed before any request (storage wiped, crypto down). */
  | 'local_failure'
  /** Over the size of an event the server takes (65 KB in Synapse). */
  | 'too_large'

/**
 * A message sent, with its server id (the permalink of a shared e-mail
 * needs it), or why not. `unsentId`: the message the timeline keeps as not
 * sent, to send again (`saveResend`); absent when it keeps none.
 */
export type SendMessageResult =
  | { ok: true; eventId: string }
  | { ok: false; error: SendMessageError; unsentId?: string }

export interface RoomListItem {
  room: Room
  /** Epoch milliseconds of the last event the client holds, 0 if none. */
  lastActivityAt: number
  /** The last message of the main timeline the client holds, if any. */
  lastMessage: RoomPreview | null
  /** A reaction to a message of the user, newer than `lastMessage`. */
  lastReaction?: RoomReaction | null
  /** The others typing in the room now. */
  typing?: readonly TypingPerson[]
  /**
   * The loaded timeline reaches the creation of the room and holds nothing
   * that lists it: no message beyond the sync. Absent: not known.
   */
  isKnownEmpty?: boolean
}

/** Someone typing, under their Matrix name. */
export interface TypingPerson {
  userId: string
  name: string
}

/** `initial`: the first sync has not answered yet, lists are not complete. */
export type SyncState = 'initial' | 'ready'

/** The session the media worker streams with. */
export interface MediaAuth {
  homeserverUrl: string
  accessToken: string
  /** Whose token it is: the media worker caches thumbnails per account. */
  userId: string
}

export interface MediaContent {
  data: Uint8Array
  mimeType: string
}

export type MediaMethod = 'crop' | 'scale'

/** What the homeserver read of a web page (its Open Graph tags). */
export interface LinkPreview {
  title: string | null
  description: string | null
  siteName: string | null
  /** The picture of the page, kept by the homeserver (`mxc://`). */
  imageMxc: string | null
  /** Its size as the page says (`og:image:width`/`height`), when it does. */
  imageWidth: number | null
  imageHeight: number | null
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
  /** Sent without sound: the other devices show it, and ring no sound (#1185). */
  isSilent?: boolean
  /** The meeting the text announces, drawn as a card by Twake Chat (D769). */
  meeting?: AnnouncedMeeting
}

export interface ChatRepository {
  /**
   * A picture (`mxc://`) at about this size, null when unavailable: cut to a
   * square (`crop`, avatars) or whole within it (`scale`).
   */
  fetchMedia(
    mxcUrl: string,
    size: number,
    method?: MediaMethod
  ): Promise<MediaContent | null>
  /**
   * A web page as the homeserver previews it: the browser never calls the
   * site. Null when the server has no preview (off, unreachable, empty).
   */
  fetchLinkPreview(roomId: string, url: string): Promise<LinkPreview | null>
  fetchSyncState(): Promise<SyncState>
  /**
   * The room the user looks at: synced in full even when it is outside the
   * window of the room list.
   */
  saveOpenRoom(roomId: string): Promise<void>
  /**
   * The search of the room list: the rooms whose name holds `query` are
   * synced too, even outside the window of the list (D504). An empty query
   * lets them go.
   */
  saveRoomSearch(query: string): Promise<void>
  /**
   * Calls the listener after any change of what the repository serves (new
   * message, read state, thread, room), with what changed: a burst is one
   * call. The listener refetches what depends on it. Returns the function
   * that stops listening.
   */
  subscribe(listener: (changes: readonly Change[]) => void): () => void
  /**
   * Calls the listener for each message of others that arrives live, once
   * readable (decrypted), never for the history of the first sync.
   */
  subscribeToIncoming(listener: (notice: IncomingNotice) => void): () => void
  /** The largest upload the homeserver accepts, in bytes; null if it does not say. */
  fetchMaxUploadSize(): Promise<number | null>
  /**
   * The bytes of the file of a message, decrypted; with `thumbnail`, those of
   * the still of a video.
   */
  fetchAttachmentContent(
    roomId: string,
    messageId: string,
    thumbnail?: boolean
  ): Promise<AttachmentContentResult>
  /**
   * The homeserver URL of the file of an unencrypted message, which a
   * service worker can stream with the token; null when encrypted or absent.
   * With `thumbnail`, that of the thumbnail the sender gave, null without one.
   */
  fetchAttachmentStreamUrl(
    roomId: string,
    messageId: string,
    thumbnail?: boolean
  ): Promise<string | null>
  /** The homeserver and the token of the session, for the media worker. */
  fetchMediaAuth(): Promise<MediaAuth | null>
  fetchPins(roomId: string): Promise<RoomPins>
  /** The message a link points at; null when the reader cannot read it. */
  fetchLinkedMessage(
    roomId: string,
    eventId: string
  ): Promise<LinkedMessage | null>
  /** Pins or unpins the messages in one update of the pinned list. */
  savePinned(
    roomId: string,
    messageIds: readonly string[],
    isPinned: boolean
  ): Promise<Result<RoomRequestError>>
  /**
   * The meetings associated with the room (lot 3 of Meetings in Chat), and
   * whether the user may change them.
   */
  fetchRoomMeetings(roomId: string): Promise<RoomMeetings>
  /** Sends a new meeting to the room as its card, and associates it. */
  saveNewRoomMeeting(
    roomId: string,
    text: string,
    meeting: AnnouncedMeeting
  ): Promise<Result<SendMessageError>>
  /** Associates the meeting of a card already in the room: nothing is sent. */
  saveRoomMeeting(
    roomId: string,
    messageId: string
  ): Promise<Result<RoomRequestError>>
  /** « Share in the room »: the card of an associated meeting again. */
  saveMeetingShared(
    roomId: string,
    id: string
  ): Promise<Result<SendMessageError>>
  /** Takes an associated meeting out of the room. */
  saveMeetingRemoved(
    roomId: string,
    id: string
  ): Promise<Result<RoomRequestError>>
  /**
   * Opens the meetings state of the room to its moderators (a direct message:
   * to its members) where the server left it to the owner. Never fails.
   */
  saveMeetingLevel(roomId: string): Promise<void>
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
    missedCalls: readonly ActivityMissedCall[]
  }>
  saveReadReceipts(
    roomId: string,
    targets: readonly ReceiptTarget[]
  ): Promise<Result<SaveReadReceiptsError>>
}

/**
 * What a change touched. `all` is unknown: everything is read again. `sync`
 * is the end of a response (the room list).
 */
export type ChangeKind =
  | 'timeline'
  | 'decrypted'
  | 'receipt'
  | 'typing'
  | 'state'
  | 'account'
  | 'crypto'
  | 'sync'
  | 'all'

export interface Change {
  kind: ChangeKind
  /** The room it happened in; absent for what is not a room's */
  roomId?: string
}
