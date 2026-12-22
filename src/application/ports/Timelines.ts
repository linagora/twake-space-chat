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

export interface Timelines {
  fetchRoomMessages(
    roomId: string,
    anchorEventId?: string
  ): Promise<readonly Message[]>
  fetchRoomEvents(
    roomId: string,
    anchorEventId?: string
  ): Promise<readonly RoomEvent[]>
  fetchHasOlderMessages(
    roomId: string,
    anchorEventId?: string
  ): Promise<boolean>
  fetchHasNewerMessages(
    roomId: string,
    anchorEventId?: string
  ): Promise<boolean>
  saveOlderMessages(
    roomId: string,
    anchorEventId?: string
  ): Promise<Result<FetchOlderMessagesError>>
  saveNewerMessages(
    roomId: string,
    anchorEventId: string
  ): Promise<Result<FetchOlderMessagesError>>
  fetchFirstMessageId(roomId: string): Promise<string | null>
  fetchRoomInfo(roomId: string): Promise<RoomInfo | null>
  fetchTypingPeople(roomId: string): Promise<readonly TypingPerson[]>
  saveTyping(
    roomId: string,
    isTyping: boolean,
    timeoutMs: number
  ): Promise<void>
  fetchIgnoredUsers(): Promise<readonly string[]>
  saveIgnoredUser(
    userId: string,
    isIgnored: boolean
  ): Promise<Result<'request_failed'>>
  fetchThreadResolution(
    roomId: string,
    threadId: string
  ): Promise<ThreadResolution>
  saveThreadResolved(
    roomId: string,
    threadId: string,
    isResolved: boolean
  ): Promise<Result<RoomRequestError>>
  fetchMessageVersions(
    roomId: string,
    messageId: string
  ): Promise<readonly MessageVersion[]>
  fetchMessageReaders(
    roomId: string,
    messageId: string
  ): Promise<readonly MessageReader[]>
  fetchThreadMessages(
    roomId: string,
    threadId: string
  ): Promise<readonly Message[] | null>
  fetchBotCommands(roomId: string): Promise<readonly BotCommand[]>
}
