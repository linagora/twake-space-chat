import {
  Direction,
  ThreadEvent,
  RelationType,
  type MatrixClient,
  type MatrixEvent,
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
import { readRoomBotCommands } from './botCommands'
import { decryptShown } from './decryptShown'
import { liveState } from './liveState'
import { readersOf, toReader } from './messageReaders'
import {
  hasHistoryBeyond,
  readMessages,
  readRoomInfo,
  readThreadMessages,
  readVersionText
} from './readMessages'
import { readRoomEvents } from './readRoomEvents'
import {
  directPeerGuess,
  directUserByRoom,
  readDirectRooms,
  readNotificationLevel
} from './roomFlags'
import { readResolvedThreadIds, THREAD_RESOLVED } from './threadResolved'

const HISTORY_PAGE_SIZE = 30

/** What the rooms hold: messages, history, threads, members, typing. */
export class MatrixTimelines implements Timelines {
  readonly #client: MatrixClient
  readonly #prefs: MatrixAccountPrefs
  readonly #notifications: MatrixNotificationSettings
  readonly #notify: () => void

  constructor(
    client: MatrixClient,
    prefs: MatrixAccountPrefs,
    notifications: MatrixNotificationSettings,
    notify: () => void
  ) {
    this.#client = client
    this.#prefs = prefs
    this.#notifications = notifications
    this.#notify = notify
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

  fetchRoomMessages(roomId: string): Promise<readonly Message[]> {
    const room = this.#client.getRoom(roomId)
    const userId = this.#client.getUserId()
    if (!room || !userId) return Promise.resolve([])
    decryptShown(this.#client, room.getLiveTimeline().getEvents())
    return Promise.resolve(
      readMessages(room, userId, this.#prefs.threadPrefs(roomId), id =>
        this.#prefs.isIgnored(id)
      ).filter(message => !this.#prefs.isIgnored(message.senderId))
    )
  }

  fetchRoomEvents(roomId: string): Promise<readonly RoomEvent[]> {
    const room = this.#client.getRoom(roomId)
    return Promise.resolve(room ? readRoomEvents(room) : [])
  }

  fetchHasOlderMessages(roomId: string): Promise<boolean> {
    const timeline = this.#client.getRoom(roomId)?.getLiveTimeline()
    // The token tells, without a round trip: a page that finds only setup
    // events reaches the creation and ends the history (D532)
    return Promise.resolve(timeline ? hasHistoryBeyond(timeline) : false)
  }

  async saveOlderMessages(
    roomId: string
  ): Promise<Result<FetchOlderMessagesError>> {
    const room = this.#client.getRoom(roomId)
    if (!room) return { ok: false, error: 'room_not_found' }
    try {
      await this.#client.paginateEventTimeline(room.getLiveTimeline(), {
        backwards: true,
        limit: HISTORY_PAGE_SIZE
      })
    } catch {
      return { ok: false, error: 'request_failed' }
    }
    // The page is read (and searched) once its encrypted events are
    // (an event that cannot be decrypted stays a notice, as in the room)
    await Promise.allSettled(
      room
        .getLiveTimeline()
        .getEvents()
        .filter(event => event.shouldAttemptDecryption())
        .map(event => this.#client.decryptEventIfNeeded(event))
    )
    return { ok: true }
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

  async fetchMessageVersions(
    roomId: string,
    messageId: string
  ): Promise<readonly MessageVersion[]> {
    const event = this.#client.getRoom(roomId)?.findEventById(messageId)
    if (!event) return []
    const original: MessageVersion = {
      text: readVersionText(event.getOriginalContent()),
      sentAt: event.getTs()
    }
    let edits: readonly MatrixEvent[]
    try {
      edits = (
        await this.#client.relations(
          roomId,
          messageId,
          RelationType.Replace,
          null
        )
      ).events
    } catch {
      const replacing = event.replacingEvent()
      edits = replacing ? [replacing] : []
    }
    // Only the author can correct a message (spec): others are ignored
    return [
      original,
      ...edits
        .filter(edit => edit.getSender() === event.getSender())
        .toSorted((a, b) => a.getTs() - b.getTs())
        .map(edit => ({
          text: readVersionText(edit.getContent()['m.new_content']),
          sentAt: edit.getTs()
        }))
    ]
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
    return (
      readThreadMessages(room, threadId, userId, id =>
        this.#prefs.isIgnored(id)
      )?.filter(message => !this.#prefs.isIgnored(message.senderId)) ?? null
    )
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
