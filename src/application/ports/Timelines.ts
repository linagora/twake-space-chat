import { type BotCommand } from '@/domain/botCommand'
import {
  type Message,
  type MessageReader,
  type MessageVersion,
  type RoomInfo
} from '@/domain/message'
import { type Result } from '@/domain/result'
import { type RoomEvent } from '@/domain/roomLine'
import { type ThreadResolution } from '@/domain/thread'

import {
  type FetchOlderMessagesError,
  type RoomRequestError,
  type TypingPerson
} from './ChatRepository'

/** The messages of rooms and threads, and what hangs on them: who typed, who read, which version, which bot commands. */
export interface Timelines {
  /**
   * The messages of the main timeline, oldest first. With `anchorEventId`,
   * the view around that message (one jump to it, made once), the latest
   * messages apart until a page joins them; for a message the server does
   * not know, the latest messages.
   */
  fetchRoomMessages(
    roomId: string,
    anchorEventId?: string
  ): Promise<readonly Message[]>
  /** Who created, added, renamed or left the room, oldest first (UX-1). */
  fetchRoomEvents(
    roomId: string,
    anchorEventId?: string
  ): Promise<readonly RoomEvent[]>
  /** The server still holds messages older than the oldest one served. */
  fetchHasOlderMessages(
    roomId: string,
    anchorEventId?: string
  ): Promise<boolean>
  /** The view around the message stops short of the latest messages. */
  fetchHasNewerMessages(
    roomId: string,
    anchorEventId?: string
  ): Promise<boolean>
  /** Loads older messages into the main timeline; they come with `subscribe`. */
  saveOlderMessages(
    roomId: string,
    anchorEventId?: string
  ): Promise<Result<FetchOlderMessagesError>>
  /**
   * Loads older messages into the main timeline until it holds where the user
   * stopped (a read receipt or their own last message), the start of the room
   * or about 300 messages; nothing when it already does. Subscribers are told.
   */
  saveUnreadHistory(roomId: string): Promise<Result<FetchOlderMessagesError>>
  /** Loads the page below the view around a message; it comes with `subscribe`. */
  saveNewerMessages(
    roomId: string,
    anchorEventId: string
  ): Promise<Result<FetchOlderMessagesError>>
  /**
   * The id of the first message of the room the user can see, asked to the
   * server in one request (no paging); null when it holds none.
   */
  fetchFirstMessageId(roomId: string): Promise<string | null>
  fetchRoomInfo(roomId: string): Promise<RoomInfo | null>
  /** The others typing in the room now. */
  fetchTypingPeople(roomId: string): Promise<readonly TypingPerson[]>
  /**
   * Tells the others the user is typing, for `timeoutMs`, or stopped. Best
   * effort: a failure only loses the notice.
   */
  saveTyping(
    roomId: string,
    isTyping: boolean,
    timeoutMs: number
  ): Promise<void>
  /** The people whose messages the user hides (`m.ignored_user_list`). */
  fetchIgnoredUsers(): Promise<readonly string[]>
  /** Their messages are hidden, held ones included, until taken back. */
  saveIgnoredUser(
    userId: string,
    isIgnored: boolean
  ): Promise<Result<'request_failed'>>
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
  /** The root of a thread then its replies, oldest first; null if unknown. */
  fetchThreadMessages(
    roomId: string,
    threadId: string
  ): Promise<readonly Message[] | null>
  /** The commands the bots of the room announce (MSC4332). */
  fetchBotCommands(roomId: string): Promise<readonly BotCommand[]>
}
