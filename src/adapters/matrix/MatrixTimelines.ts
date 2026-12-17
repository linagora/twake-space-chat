import {
  Direction,
  ThreadEvent,
  type MatrixClient,
  type Room as ClientRoom
} from 'matrix-js-sdk'

import {
  type FetchOlderMessagesError,
  type RoomRequestError,
  type TypingPerson
} from '@/application/ports/ChatRepository'
import { type Timelines } from '@/application/ports/Timelines'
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

import { type MatrixAccountPrefs } from './MatrixAccountPrefs'
import { type MatrixNotificationSettings } from './MatrixNotificationSettings'
import { QuotedMessages } from './QuotedMessages'
import { readRoomBotCommands } from './botCommands'
import { decryptShown } from './decryptShown'
import { liveState } from './liveState'
import { eventsOf } from './mainTimeline'
import { readMessageReaders } from './messageReaders'
import { withShields } from './messageShield'
import { readMessageVersions } from './messageVersions'
import {
  fetchFirstMessage,
  hasHistoryBeyond,
  readMessages,
  readRoomInfo,
  readThreadMessages
} from './readMessages'
import { readRoomEvents } from './readRoomEvents'
import {
  directPeerGuess,
  directUserByRoom,
  readDirectRooms,
  readNotificationLevel
} from './roomFlags'
import { readResolvedThreadIds, THREAD_RESOLVED } from './threadResolved'
import { isDetached, TimelineChains } from './timelineChain'

const HISTORY_PAGE_SIZE = 30

export class MatrixTimelines implements Timelines {
  readonly #client: MatrixClient
  readonly #prefs: MatrixAccountPrefs
  readonly #notifications: MatrixNotificationSettings
  readonly #notify: (roomId?: string) => void
  readonly #chains: TimelineChains
  readonly #quotes: QuotedMessages

  constructor(
    client: MatrixClient,
    prefs: MatrixAccountPrefs,
    notifications: MatrixNotificationSettings,
    notify: (roomId?: string) => void
  ) {
    this.#client = client
    this.#prefs = prefs
    this.#notifications = notifications
    this.#notify = notify
    this.#chains = new TimelineChains(client)
    this.#quotes = new QuotedMessages(client, notify)
  }

  readonly #threadWatched = new WeakSet<ClientRoom>()

  #watchThreads(room: ClientRoom): void {
    if (this.#threadWatched.has(room)) return
    this.#threadWatched.add(room)
    room.on(ThreadEvent.Update, () => {
      this.#notify()
    })
  }

  async fetchRoomMessages(
    roomId: string,
    anchorEventId?: string
  ): Promise<readonly Message[]> {
    const room = this.#client.getRoom(roomId)
    const userId = this.#client.getUserId()
    if (!room || !userId) return []
    const events = eventsOf(await this.#chains.of(room, anchorEventId))
    decryptShown(this.#client, events)
    const messages = readMessages(
      room,
      userId,
      this.#prefs.threadPrefs(roomId),
      id => this.#prefs.isIgnored(id),
      events,
      this.#quotes.found(roomId)
    ).filter(message => !this.#prefs.isIgnored(message.senderId))
    this.#quotes.ask(roomId, messages)
    return withShields(this.#client, roomId, messages, events)
  }

  async fetchRoomEvents(
    roomId: string,
    anchorEventId?: string
  ): Promise<readonly RoomEvent[]> {
    const room = this.#client.getRoom(roomId)
    return room
      ? readRoomEvents(
          room,
          eventsOf(await this.#chains.of(room, anchorEventId))
        )
      : []
  }

  async fetchHasOlderMessages(
    roomId: string,
    anchorEventId?: string
  ): Promise<boolean> {
    const room = this.#client.getRoom(roomId)
    const oldest = room && (await this.#chains.of(room, anchorEventId))[0]
    return oldest ? hasHistoryBeyond(oldest) : false
  }

  async fetchHasNewerMessages(
    roomId: string,
    anchorEventId?: string
  ): Promise<boolean> {
    const room = this.#client.getRoom(roomId)
    return room
      ? isDetached(room, await this.#chains.of(room, anchorEventId))
      : false
  }

  saveOlderMessages(
    roomId: string,
    anchorEventId?: string
  ): Promise<Result<FetchOlderMessagesError>> {
    return this.#page(roomId, anchorEventId, true)
  }

  saveNewerMessages(
    roomId: string,
    anchorEventId: string
  ): Promise<Result<FetchOlderMessagesError>> {
    return this.#page(roomId, anchorEventId, false)
  }

  async #page(
    roomId: string,
    anchorEventId: string | undefined,
    backwards: boolean
  ): Promise<Result<FetchOlderMessagesError>> {
    const room = this.#client.getRoom(roomId)
    return room
      ? this.#chains.paginate(room, anchorEventId, backwards)
      : { ok: false, error: 'room_not_found' }
  }

  async fetchFirstMessageId(roomId: string): Promise<string | null> {
    return (await fetchFirstMessage(this.#client, roomId))?.getId() ?? null
  }

  fetchRoomInfo(roomId: string): Promise<RoomInfo | null> {
    const room = this.#client.getRoom(roomId)
    const membership = room?.getMyMembership()
    return Promise.resolve(
      room && membership !== 'leave' && membership !== 'ban'
        ? withDirectUser(
            readRoomInfo(
              room,
              readNotificationLevel(this.#notifications.pushRules(), roomId)
            ),
            directUserByRoom(readDirectRooms(this.#client)).get(roomId) ??
              (room.getJoinedMemberCount() === 2 &&
              !liveState(room)?.getStateEvents('m.room.name', '')
                ? directPeerGuess(room, this.#client.getUserId() ?? '')
                : undefined),
            room
          )
        : null
    )
  }

  fetchTypingPeople(roomId: string): Promise<readonly TypingPerson[]> {
    const userId = this.#client.getUserId()
    const members = this.#client.getRoom(roomId)?.getMembers() ?? []
    return Promise.resolve(
      members
        .filter(member => member.typing && member.userId !== userId)
        .map(({ userId, name }) => ({ userId, name }))
    )
  }

  async saveTyping(
    roomId: string,
    isTyping: boolean,
    timeoutMs: number
  ): Promise<void> {
    try {
      await this.#client.sendTyping(roomId, isTyping, timeoutMs)
    } catch {
      // A lost notice only hides « is typing » for a few seconds
    }
  }

  fetchIgnoredUsers(): Promise<readonly string[]> {
    return this.#prefs.fetchIgnoredUsers()
  }

  saveIgnoredUser(
    userId: string,
    isIgnored: boolean
  ): Promise<Result<'request_failed'>> {
    return this.#prefs.saveIgnoredUser(userId, isIgnored)
  }

  fetchThreadResolution(
    roomId: string,
    threadId: string
  ): Promise<ThreadResolution> {
    const room = this.#client.getRoom(roomId)
    const userId = this.#client.getUserId()
    if (!room || !userId) {
      return Promise.resolve({ isResolved: false, canChange: false })
    }
    const state = liveState(room)
    return Promise.resolve({
      isResolved: readResolvedThreadIds(room).has(threadId),
      canChange: state?.maySendStateEvent(THREAD_RESOLVED, userId) ?? false
    })
  }

  async saveThreadResolved(
    roomId: string,
    threadId: string,
    isResolved: boolean
  ): Promise<Result<RoomRequestError>> {
    try {
      await this.#client.sendStateEvent(
        roomId,
        THREAD_RESOLVED,
        { resolved: isResolved },
        threadId
      )
    } catch {
      return { ok: false, error: 'request_failed' }
    }
    this.#notify()
    return { ok: true }
  }

  fetchMessageVersions(
    roomId: string,
    messageId: string
  ): Promise<readonly MessageVersion[]> {
    return readMessageVersions(this.#client, roomId, messageId)
  }

  fetchMessageReaders(
    roomId: string,
    messageId: string
  ): Promise<readonly MessageReader[]> {
    return Promise.resolve(readMessageReaders(this.#client, roomId, messageId))
  }

  async fetchThreadMessages(
    roomId: string,
    threadId: string
  ): Promise<readonly Message[] | null> {
    const room = this.#client.getRoom(roomId)
    const userId = this.#client.getUserId()
    if (!room || !userId) return null
    this.#watchThreads(room)
    const root = room.getThread(threadId) ? null : room.findEventById(threadId)
    const thread =
      room.getThread(threadId) ??
      (root ? room.createThread(threadId, root, [], true) : undefined)
    if (thread?.liveTimeline.getPaginationToken(Direction.Backward)) {
      await this.#client
        .paginateEventTimeline(thread.liveTimeline, {
          backwards: true,
          limit: HISTORY_PAGE_SIZE
        })
        .catch(() => undefined)
    }
    if (thread) decryptShown(this.#client, thread.liveTimeline.getEvents())
    const messages = readThreadMessages(
      room,
      threadId,
      userId,
      id => this.#prefs.isIgnored(id),
      this.#quotes.found(roomId)
    )?.filter(message => !this.#prefs.isIgnored(message.senderId))
    this.#quotes.ask(roomId, messages)
    return messages
      ? withShields(this.#client, roomId, messages, [
          ...(thread?.rootEvent ? [thread.rootEvent] : []),
          ...(thread?.events ?? [])
        ])
      : null
  }

  fetchBotCommands(roomId: string): Promise<readonly BotCommand[]> {
    const room = this.#client.getRoom(roomId)
    return Promise.resolve(room ? readRoomBotCommands(room) : [])
  }
}

function withDirectUser(
  info: RoomInfo,
  userId: string | undefined,
  room: ClientRoom
): RoomInfo {
  if (!userId) return info
  const name: unknown = liveState(room)
    ?.getStateEvents('m.room.name', '')
    ?.getContent().name
  return {
    ...info,
    directUserId: userId,
    ...(typeof name === 'string' && name !== '' ? { hasName: true } : {})
  }
}
