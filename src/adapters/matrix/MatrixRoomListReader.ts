import {
  EventType,
  type MatrixClient,
  type MatrixEvent,
  type Room as ClientRoom
} from 'matrix-js-sdk'
import { type SlidingSync } from 'matrix-js-sdk/lib/sliding-sync'

import {
  type RoomListItem,
  type RoomRequestError
} from '@/application/ports/ChatRepository'
import { type RoomList } from '@/application/ports/RoomList'
import {
  type RoomFlags,
  type RoomReadState,
  type RoomTag,
  MAIN_TIMELINE
} from '@/domain/readState'
import { type Result } from '@/domain/result'
import { type Room } from '@/domain/room'
import { type ThreadPref } from '@/domain/threadFollow'

import { type MatrixNotificationSettings } from './MatrixNotificationSettings'
import { decryptShown } from './decryptShown'
import { localEcho, sameJson } from './localEcho'
import {
  getParentSpaceIds,
  getSpaceRooms,
  type SlidingSyncRoomSnapshot
} from './normalizeSlidingSyncRoom'
import { readMainState } from './readMainState'
import {
  fetchLastMessage,
  findLastMessage,
  findLastReactionToMe,
  hasHistoryBeyond,
  readFormerMember,
  readReplacementRoom,
  readRoomAvatar,
  readRoomName,
  readRoomPreview
} from './readMessages'
import { readThreadStates } from './readThreadStates'
import {
  FOLDER_TAG_PREFIX,
  MARKED_UNREAD_TYPES,
  MATRIX_TAGS,
  directPeerGuess,
  directUserByRoom,
  addDirectRoom,
  readDirectRooms,
  readDirectFromInvites,
  readNotificationLevel,
  readRoomFolders,
  readRoomTag
} from './roomFlags'

/** The list of `startSlidingSync`, widened by this many rooms at a time. */
export const ROOM_LIST = 'all'
const ROOM_LIST_STEP = 100

/** The rooms the sync brought: list, spaces, flags and read state. */
export class MatrixRoomListReader implements RoomList {
  readonly #client: MatrixClient
  readonly #slidingSync: SlidingSync
  readonly #snapshots: ReadonlyMap<string, SlidingSyncRoomSnapshot>
  readonly #notifications: MatrixNotificationSettings
  /** By room, then by thread (`main` included): the receipts this device sent. */
  readonly #readMarks: ReadonlyMap<string, ReadonlyMap<string, string>>
  readonly #threadPrefs: (roomId: string) => Map<string, ThreadPref>
  readonly #isIgnored: (userId: string) => boolean
  readonly #notify: () => void
  /** The tag chosen here, shown before the sync confirms it. */
  readonly #tags = new Map<string, RoomTag | null>()
  /** The folders chosen here, shown before the sync confirms them. */
  readonly #folders = new Map<string, string[]>()
  /** « Mark as unread » chosen here, shown before the sync confirms it. */
  readonly #markedUnread = new Map<string, boolean>()
  /** By room, the last message past the sync window: null while asked or none. */
  readonly #lastBeyondSync = new Map<string, MatrixEvent | null>()
  /** One request at a time: a large account would send them all at once. */
  #lastBeyondSyncQueue = Promise.resolve()

  constructor(
    client: MatrixClient,
    slidingSync: SlidingSync,
    snapshots: ReadonlyMap<string, SlidingSyncRoomSnapshot>,
    notifications: MatrixNotificationSettings,
    readMarks: ReadonlyMap<string, ReadonlyMap<string, string>>,
    threadPrefs: (roomId: string) => Map<string, ThreadPref>,
    isIgnored: (userId: string) => boolean,
    notify: () => void
  ) {
    this.#client = client
    this.#slidingSync = slidingSync
    this.#snapshots = snapshots
    this.#notifications = notifications
    this.#readMarks = readMarks
    this.#threadPrefs = threadPrefs
    this.#isIgnored = isIgnored
    this.#notify = notify
  }

  saveMoreRooms(): Promise<boolean> {
    const list = this.#slidingSync.getListData(ROOM_LIST)
    const [, end = 0] =
      this.#slidingSync.getListParams(ROOM_LIST)?.ranges[0] ?? []
    const total = list?.joinedCount ?? 0
    if (end + 1 >= total) return Promise.resolve(false)
    this.#slidingSync.setListRanges(ROOM_LIST, [[0, end + ROOM_LIST_STEP]])
    return Promise.resolve(true)
  }

  fetchRoomList(): Promise<readonly RoomListItem[]> {
    const userId = this.#client.getUserId() ?? ''
    // Read once, not for each room of a large account
    const directRoomIds = this.directRoomIds()
    const directUsers = directUserByRoom(readDirectRooms(this.#client))
    const peerOf = (
      room: ClientRoom | null,
      known?: string
    ): string | undefined => known ?? directPeerGuess(room, userId)
    return Promise.resolve(
      [...this.#snapshots.entries()]
        // Invitations are listed apart (RoomManagement), left rooms not at all
        .filter(([roomId]) => {
          const room = this.#client.getRoom(roomId)
          const membership = room?.getMyMembership()
          if (membership !== undefined && membership !== 'join') return false
          // An upgraded room gives its row to the new one once joined (#462)
          const next = room ? readReplacementRoom(room) : null
          return (
            next === null ||
            this.#client.getRoom(next)?.getMyMembership() !== 'join'
          )
        })
        .map(([roomId, snapshot]) => {
          const room = this.#client.getRoom(roomId)
          const lastEvent = room
            ? (findLastMessage(room, this.#isIgnored) ??
              (snapshot.room.isSpace
                ? undefined
                : this.#lastMessageBeyondSync(room)))
            : undefined
          // The SDK decrypts the last event of a room, which may turn out to
          // be a reaction: the message before it is asked for here
          if (lastEvent) decryptShown(this.#client, [lastEvent])
          const isDirectRoom =
            directRoomIds.has(roomId) || snapshot.room.kind === 'direct'
          const replacedBy = room ? readReplacementRoom(room) : null
          return {
            room: {
              ...snapshot.room,
              name: room
                ? readRoomName(room, snapshot.room.name)
                : snapshot.room.name,
              // m.direct, the account data every Matrix client writes for a DM
              kind: isDirectRoom ? 'direct' : snapshot.room.kind,
              ...(isDirectRoom && peerOf(room, directUsers.get(roomId))
                ? { directUserId: peerOf(room, directUsers.get(roomId)) }
                : {}),
              ...(isDirectRoom && snapshot.hasName ? { hasName: true } : {}),
              avatarUrl: room ? readRoomAvatar(room) : null,
              ...(replacedBy ? { replacedBy } : {}),
              ...(isDirectRoom &&
              (snapshot.isEmpty === true || (room && readFormerMember(room)))
                ? { isPeerGone: true }
                : {}),
              parentSpaceIds: getParentSpaceIds(this.#snapshots, roomId)
            },
            // The last message, else the creation: never a state event, which
            // a bridge rewrites in bursts and would reorder the list for nothing
            lastActivityAt: lastEvent?.getTs() ?? snapshot.room.createdAt ?? 0,
            // The line under the name of the room in the list
            lastMessage:
              room && lastEvent
                ? readRoomPreview(lastEvent, room, userId)
                : null,
            lastReaction: room
              ? findLastReactionToMe(room, userId, lastEvent, this.#isIgnored)
              : null,
            // ponytail: every member of every room on each refresh; read the
            // typing event itself if large rooms show up in the profiles
            typing: room
              ? room
                  .getMembers()
                  .filter(member => member.typing && member.userId !== userId)
                  .map(member => ({ userId: member.userId, name: member.name }))
              : []
          }
        })
    )
  }

  /**
   * A bridge can push the last message out of the 20 events of the sync: it
   * is asked once to the server, and the list refreshes when it comes.
   */
  #lastMessageBeyondSync(room: ClientRoom): MatrixEvent | undefined {
    const known = this.#lastBeyondSync.get(room.roomId)
    if (known !== undefined) return known ?? undefined
    if (!hasHistoryBeyond(room.getLiveTimeline())) return undefined
    this.#lastBeyondSync.set(room.roomId, null)
    this.#lastBeyondSyncQueue = this.#lastBeyondSyncQueue.then(() =>
      this.#askLastMessage(room.roomId)
    )
    return undefined
  }

  async #askLastMessage(roomId: string): Promise<void> {
    try {
      const event = await fetchLastMessage(this.#client, roomId)
      if (!event) return
      this.#lastBeyondSync.set(roomId, event)
      this.#notify()
    } catch {
      // ponytail: not asked again this session; the room keeps its creation
    }
  }

  directRoomIds(): Set<string> {
    const direct = readDirectRooms(this.#client)
    const ids = new Set(Object.values(direct).flat())
    const missing = [...readDirectFromInvites(this.#client)].filter(
      ([roomId]) => !ids.has(roomId)
    )
    for (const [roomId] of missing) ids.add(roomId)
    if (missing.length > 0) this.#repairDirect(missing)
    return ids
  }

  /** Rooms already written to m.direct this session, or being written. */
  readonly #repaired = new Set<string>()

  /**
   * Writes to m.direct the direct rooms another client accepted without it,
   * so that every client of the user sees them as conversations.
   */
  #repairDirect(missing: readonly (readonly [string, string])[]): void {
    const fresh = missing.filter(([roomId]) => !this.#repaired.has(roomId))
    for (const [roomId] of fresh) this.#repaired.add(roomId)
    // One after the other: each write starts from the server copy
    // ponytail: not retried this session when the write fails; read as direct anyway
    for (const [roomId, inviter] of fresh) {
      this.#repairQueue = this.#repairQueue
        .then(() => addDirectRoom(this.#client, inviter, roomId))
        .catch(() => undefined)
    }
  }

  #repairQueue: Promise<void> = Promise.resolve()

  fetchSpaceRooms(spaceId: string): Promise<readonly Room[]> {
    return Promise.resolve(getSpaceRooms(this.#snapshots, spaceId))
  }

  fetchRoomFlags(roomId: string): Promise<RoomFlags> {
    const room = this.#client.getRoom(roomId)
    const marked = MARKED_UNREAD_TYPES.map(type =>
      room?.getAccountData(type)?.getContent()
    ).find(content => content !== undefined)
    const synced = marked?.unread === true
    // What the user just chose wins until the sync brings it back
    const markedUnread = localEcho(this.#markedUnread.get(roomId), synced)
    if (markedUnread.isEchoed) this.#markedUnread.delete(roomId)
    const syncedTag = readRoomTag(
      room?.getAccountData(EventType.Tag)?.getContent()
    )
    const tag = localEcho(this.#tags.get(roomId), syncedTag)
    if (tag.isEchoed) this.#tags.delete(roomId)
    const folders = localEcho(
      this.#folders.get(roomId),
      readRoomFolders(room?.getAccountData(EventType.Tag)?.getContent()),
      sameJson
    )
    if (folders.isEchoed) this.#folders.delete(roomId)
    return Promise.resolve({
      notificationLevel: readNotificationLevel(
        this.#notifications.pushRules(),
        roomId
      ),
      isMarkedUnread: markedUnread.value,
      tag: tag.value,
      folders: folders.value
    })
  }

  async saveRoomTag(
    roomId: string,
    tag: RoomTag | null
  ): Promise<Result<RoomRequestError>> {
    const wanted = tag === null ? null : MATRIX_TAGS[tag]
    try {
      // A room is in one place of the list: the other tag goes
      for (const name of Object.values(MATRIX_TAGS)) {
        if (name !== wanted) await this.#client.deleteRoomTag(roomId, name)
      }
      if (wanted) await this.#client.setRoomTag(roomId, wanted, {})
    } catch {
      return { ok: false, error: 'request_failed' }
    }
    this.#tags.set(roomId, tag)
    this.#notify()
    return { ok: true }
  }

  async saveRoomFolder(
    roomId: string,
    folder: string,
    isIn: boolean
  ): Promise<Result<RoomRequestError>> {
    const name = FOLDER_TAG_PREFIX + folder
    try {
      if (isIn) await this.#client.setRoomTag(roomId, name, {})
      else await this.#client.deleteRoomTag(roomId, name)
    } catch {
      return { ok: false, error: 'request_failed' }
    }
    const now = this.#foldersNow(roomId).filter(each => each !== folder)
    this.#folders.set(roomId, (isIn ? [...now, folder] : now).sort())
    this.#notify()
    return { ok: true }
  }

  /** The folders shown now: what was chosen here, else what the sync holds. */
  #foldersNow(roomId: string): string[] {
    return (
      this.#folders.get(roomId) ??
      readRoomFolders(
        this.#client
          .getRoom(roomId)
          ?.getAccountData(EventType.Tag)
          ?.getContent()
      )
    )
  }

  async saveMarkedUnread(
    roomId: string,
    isMarkedUnread: boolean
  ): Promise<Result<RoomRequestError>> {
    // No need of the room on this device: a row of the cached list, before
    // the sync brought its room, can be marked too
    try {
      await this.#client.setRoomAccountData(roomId, EventType.MarkedUnread, {
        unread: isMarkedUnread
      })
    } catch {
      return { ok: false, error: 'request_failed' }
    }
    this.#markedUnread.set(roomId, isMarkedUnread)
    this.#notify()
    return { ok: true }
  }

  fetchRoomReadState(roomId: string): Promise<RoomReadState | null> {
    const readState = this.#snapshots.get(roomId)?.readState
    const room = this.#client.getRoom(roomId)
    const userId = this.#client.getUserId()
    if (!readState) return Promise.resolve(null)
    return Promise.resolve(
      room && userId
        ? {
            ...readState,
            main: readMainState(
              room,
              userId,
              this.#readMarks.get(roomId)?.get(MAIN_TIMELINE) ?? null,
              this.#isIgnored
            ),
            threads: readThreadStates(
              room,
              userId,
              this.#readMarks.get(roomId),
              this.#threadPrefs(roomId),
              this.#isIgnored
            )
          }
        : readState
    )
  }
}
