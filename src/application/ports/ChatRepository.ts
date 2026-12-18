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

export type SendMessageResult =
  | { ok: true; eventId: string }
  | { ok: false; error: SendMessageError; unsentId?: string }

export interface RoomListItem {
  room: Room
  lastActivityAt: number
  lastMessage: RoomPreview | null
  lastReaction?: RoomReaction | null
  typing?: readonly TypingPerson[]
  isKnownEmpty?: boolean
}

export interface TypingPerson {
  userId: string
  name: string
}

export type SyncState = 'initial' | 'ready'

export interface MediaAuth {
  homeserverUrl: string
  accessToken: string
  userId: string
}

export interface MediaContent {
  data: Uint8Array
  mimeType: string
}

export type MediaMethod = 'crop' | 'scale'

export interface LinkPreview {
  title: string | null
  description: string | null
  siteName: string | null
  imageMxc: string | null
  imageWidth: number | null
  imageHeight: number | null
}

export interface OutgoingMessageOptions {
  replyToId?: string | null
  mentions?: readonly Mention[]
  command?: BotCommand | null
  isEmote?: boolean
  isSilent?: boolean
  meeting?: AnnouncedMeeting
}

export interface ChatRepository {
  fetchMedia(
    mxcUrl: string,
    size: number,
    method?: MediaMethod
  ): Promise<MediaContent | null>
  fetchLinkPreview(roomId: string, url: string): Promise<LinkPreview | null>
  fetchSyncState(): Promise<SyncState>
  saveOpenRoom(roomId: string): Promise<void>
  saveRoomSearch(query: string): Promise<void>
  subscribe(listener: (changes: readonly Change[]) => void): () => void
  subscribeToIncoming(listener: (notice: IncomingNotice) => void): () => void
  fetchMaxUploadSize(): Promise<number | null>
  fetchAttachmentContent(
    roomId: string,
    messageId: string,
    thumbnail?: boolean
  ): Promise<AttachmentContentResult>
  fetchAttachmentStreamUrl(
    roomId: string,
    messageId: string,
    thumbnail?: boolean
  ): Promise<string | null>
  fetchMediaAuth(): Promise<MediaAuth | null>
  fetchPins(roomId: string): Promise<RoomPins>
  fetchLinkedMessage(
    roomId: string,
    eventId: string
  ): Promise<LinkedMessage | null>
  savePinned(
    roomId: string,
    messageIds: readonly string[],
    isPinned: boolean
  ): Promise<Result<RoomRequestError>>
  fetchRoomMeetings(roomId: string): Promise<RoomMeetings>
  saveNewRoomMeeting(
    roomId: string,
    text: string,
    meeting: AnnouncedMeeting
  ): Promise<Result<SendMessageError>>
  saveRoomMeeting(
    roomId: string,
    messageId: string
  ): Promise<Result<RoomRequestError>>
  saveMeetingShared(
    roomId: string,
    id: string
  ): Promise<Result<SendMessageError>>
  saveMeetingRemoved(
    roomId: string,
    id: string
  ): Promise<Result<RoomRequestError>>
  saveMeetingLevel(roomId: string): Promise<void>
  fetchRoomThreads(roomId: string): Promise<readonly ThreadSummary[]>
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
  roomId?: string
}
