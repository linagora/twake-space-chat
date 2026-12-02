import {
  Direction,
  ThreadEvent,
  type MatrixClient,
  type Room as ClientRoom
} from 'matrix-js-sdk'

import { REQUEST_TIMEOUT_MS } from '@/adapters/http'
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
import { readRoomBotCommands } from './botCommands'
import { decryptShown } from './decryptShown'
import { liveState } from './liveState'
import { eventsOf } from './mainTimeline'
import { readersOf, toReader } from './messageReaders'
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
import { RoomEventFinder } from './roomEventFinder'
import { loadedRoom } from './roomMembers'
import { readResolvedThreadIds, THREAD_RESOLVED } from './threadResolved'
import { isDetached, TimelineChains } from './timelineChain'

const HISTORY_PAGE_SIZE = 30

/** What the rooms hold: messages, history, threads, members, typing. */
export class MatrixTimelines implements Timelines {
  readonly #client: MatrixClient
  readonly #prefs: MatrixAccountPrefs
  readonly #notifications: MatrixNotificationSettings
  readonly #notify: (roomId?: string) => void
  readonly #chains: TimelineChains
  readonly #events: RoomEventFinder
  /** Quoted messages asked: in flight, fetched, or gone for good. */
  readonly #asked = new Set<string>()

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
    this.#events = new RoomEventFinder(client)
  }

  /**
   * The quoted messages a read could not find, asked of the server in the
   * background, once each; the next read finds them. Gone or refused (404,
   * 403) is final; any other failure is asked again at a later read. One
   * signal for the room once all settled, if any came.
   */
  #askQuotes(roomId: string, messages?: readonly Message[]): void {
    const asking: Promise<boolean>[] = []
    for (const { replyTo } of messages ?? []) {
      if (!replyTo || replyTo.senderName !== null || replyTo.isDeleted) continue
      const key = `${roomId}|${replyTo.messageId}`
      if (this.#asked.has(key)) continue
      this.#asked.add(key)
      asking.push(this.#askQuote(roomId, replyTo.messageId, key))
    }
    if (asking.length === 0) return
    void Promise.all(asking).then(results => {
      if (results.includes(true)) this.#notify(roomId)
    })
  }

  async #askQuote(
    roomId: string,
    eventId: string,
    key: string
  ): Promise<boolean> {
    try {
      const event = await this.#events.fetch(
        roomId,
        eventId,
        REQUEST_TIMEOUT_MS
      )
      const sender = event.getSender()
      // Lazy members: the author's name needs the list, shared with the composer
      if (sender && !this.#client.getRoom(roomId)?.getMember(sender)) {
        await loadedRoom(this.#client, roomId)
      }
      return true
    } catch (error) {
      const status = (error as { httpStatus?: number }).httpStatus
      if (status !== 404 && status !== 403) this.#asked.delete(key)
      return false
    }
  }

  readonly #threadWatched = new WeakSet<ClientRoom>()

  /**
   * The threads of a room, watched once a thread is shown or answered: one
   * born from a first reply fills in after it, its events loaded without a
   * timeline event (the client does not pass thread events on).
   */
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
      id => this.#events.fetched(roomId, id)
    ).filter(message => !this.#prefs.isIgnored(message.senderId))
    this.#askQuotes(roomId, messages)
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
    // The token tells, without a round trip: a page that finds only setup
    // events reaches the creation and ends the history (D532)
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
    // The SDK keeps a room the user left, or was removed or banned from,
    // elsewhere: it is no longer theirs to read (D166)
    const membership = room?.getMyMembership()
    return Promise.resolve(
      room && membership !== 'leave' && membership !== 'ban'
        ? withDirectUser(
            readRoomInfo(
              room,
              readNotificationLevel(this.#notifications.pushRules(), roomId)
            ),
            directUserByRoom(readDirectRooms(this.#client)).get(roomId) ??
              // A direct room another client left out of m.direct: no name
              // of its own, two people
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
      // A state event is never encrypted: only the id of the root leaks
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
    const room = this.#client.getRoom(roomId)
    const event = room?.findEventById(messageId)
    const userId = this.#client.getUserId()
    if (!room || !event) return Promise.resolve([])
    return Promise.resolve(
      readersOf(room, event, userId ?? null).map(id => toReader(room, id))
    )
  }

  async fetchThreadMessages(
    roomId: string,
    threadId: string
  ): Promise<readonly Message[] | null> {
    const room = this.#client.getRoom(roomId)
    const userId = this.#client.getUserId()
    if (!room || !userId) return null
    this.#watchThreads(room)
    // A thread about to start: made here, as Element does when it opens
    // one, so that the first reply of the user goes in it (the SDK makes a
    // thread from a reply of another, never from its own echo)
    const root = room.getThread(threadId) ? null : room.findEventById(threadId)
    const thread =
      room.getThread(threadId) ??
      (root ? room.createThread(threadId, root, [], true) : undefined)
    // A thread first shown may only hold its last reply: load its history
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
      id => this.#events.fetched(roomId, id)
    )?.filter(message => !this.#prefs.isIgnored(message.senderId))
    this.#askQuotes(roomId, messages)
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
