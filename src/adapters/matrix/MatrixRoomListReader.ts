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
import {
  type RoomList,
  type RoomListProgress
} from '@/application/ports/RoomList'
import { ignoreExpected } from '@/domain/expected'
import { ROOM_NOTIFICATION_PREFS_TYPE } from '@/domain/extensions'
import {
  type RoomFlags,
  type RoomReadState,
  type RoomTag,
  MAIN_TIMELINE
} from '@/domain/readState'
import { type Result } from '@/domain/result'
import { type Room } from '@/domain/room'
import { ROOM_LIST_AUTO_MAX } from '@/domain/roomListProgress'
import {
  muteEnds,
  readRoomNotificationPrefs,
  withRoomNotificationPrefs,
  type RoomNotificationPrefs,
  type StoredRoomNotificationPrefs
} from '@/domain/roomNotificationPrefs'
import { type ThreadPref } from '@/domain/threadFollow'

import { type MatrixNotificationSettings } from './MatrixNotificationSettings'
import { decryptShown } from './decryptShown'
import { isKnownEmpty } from './knownEmpty'
import { localEcho, sameJson } from './localEcho'
import {
  getParentSpaceIds,
  getSpaceRooms,
  type SlidingSyncRoomSnapshot
} from './normalizeSlidingSyncRoom'
import { readMainState } from './readMainState'
import {
  fetchLastMessage,
  findLastActivityTs,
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
  readMobilePush,
  readSuppressRoomMention,
  readNotificationLevel,
  readRoomFolders,
  readRoomTag
} from './roomFlags'

/** The list of `startSlidingSync`, widened by this many rooms at a time. */
export const ROOM_LIST = 'all'
export const ROOM_LIST_STEP = 100
// The automatic maximum of the list lives in the domain
export { ROOM_LIST_AUTO_MAX }
/** The pause before an automatic step: the open room and the typing go first. */
const ROOM_LIST_STEP_DELAY_MS = 250

/** A direct room with no message whose timeline reaches its creation. */
function knownEmptyFlag(
  room: ClientRoom | null,
  isDirectRoom: boolean,
  lastEvent: MatrixEvent | undefined
): { isKnownEmpty: true } | undefined {
  return room && isDirectRoom && !lastEvent && isKnownEmpty(room)
    ? { isKnownEmpty: true }
    : undefined
}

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
  /** A room was just opened and its first response is not in yet. */
  readonly #isRoomOpening: () => boolean
  /**
   * A widening of the list: waiting to be sent (after a pause, or while a room
   * opens), sent and not answered yet, or none. Never two at a time.
   */
  #step: 'idle' | 'waiting' | 'sent' = 'idle'
  /** The tag chosen here, shown before the sync confirms it. */
  readonly #tags = new Map<string, RoomTag | null>()
  /** The folders chosen here, shown before the sync confirms them. */
  readonly #folders = new Map<string, string[]>()
  /** « Mark as unread » chosen here, shown before the sync confirms it. */
  readonly #markedUnread = new Map<string, boolean>()
  /** The advanced settings saved here, shown before the sync confirms them. */
  readonly #notificationPrefsHere = new Map<
    string,
    StoredRoomNotificationPrefs
  >()
  /** « Mobile notifications » saved here, until the sync brings the rule. */
  readonly #mobileHere = new Map<string, boolean>()
  /** « Suppress @room » saved here, until the sync brings the rule. */
  readonly #suppressHere = new Map<string, boolean>()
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
    notify: () => void,
    isRoomOpening: () => boolean = () => false
  ) {
    this.#client = client
    this.#slidingSync = slidingSync
    this.#snapshots = snapshots
    this.#notifications = notifications
    this.#readMarks = readMarks
    this.#threadPrefs = threadPrefs
    this.#isIgnored = isIgnored
    this.#notify = notify
    this.#isRoomOpening = isRoomOpening
  }

  saveMoreRooms(): Promise<boolean> {
    const { end, total } = this.#window()
    if (end + 1 >= total) return Promise.resolve(false)
    // The step under way brings more
    if (this.#step === 'idle') this.#startStep(0)
    return Promise.resolve(true)
  }

  fetchRoomListProgress(): Promise<RoomListProgress> {
    const { total } = this.#window()
    return Promise.resolve({
      shown: Math.min(this.#snapshots.size, total),
      total,
      isLoadingMore: this.#step !== 'idle'
    })
  }

  /** A step of the list is waiting or in flight. */
  isWidening(): boolean {
    return this.#step !== 'idle'
  }

  /**
   * Called when a response of the sync is processed: the step it answered is
   * over, and the list widens again up to `ROOM_LIST_AUTO_MAX` rooms.
   */
  continueFilling(): void {
    if (this.#step === 'sent') this.#step = 'idle'
    const { end, total } = this.#window()
    if (
      this.#step === 'idle' &&
      end + 1 < total &&
      end + 1 < ROOM_LIST_AUTO_MAX
    ) {
      this.#startStep(ROOM_LIST_STEP_DELAY_MS)
    }
  }

  #window(): { end: number; total: number } {
    const [, end = 0] =
      this.#slidingSync.getListParams(ROOM_LIST)?.ranges[0] ?? []
    return {
      end,
      total: this.#slidingSync.getListData(ROOM_LIST)?.joinedCount ?? 0
    }
  }

  #startStep(delayMs: number): void {
    this.#step = 'waiting'
    this.#notify()
    const send = (): void => {
      // A big step must not delay the timeline of the room being opened
      if (this.#isRoomOpening()) {
        setTimeout(send, ROOM_LIST_STEP_DELAY_MS)
        return
      }
      this.#step = 'sent'
      this.#slidingSync.setListRanges(ROOM_LIST, [
        [0, this.#window().end + ROOM_LIST_STEP]
      ])
    }
    setTimeout(send, delayMs)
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
              ...(snapshot.hasName ? { hasName: true } : {}),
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
            lastActivityAt:
              (room && findLastActivityTs(room, lastEvent, this.#isIgnored)) ??
              snapshot.room.createdAt ??
              0,
            // The line under the name of the room in the list
            lastMessage:
              room && lastEvent
                ? readRoomPreview(lastEvent, room, userId)
                : null,
            lastReaction: room
              ? findLastReactionToMe(room, userId, lastEvent, this.#isIgnored)
              : null,
            ...knownEmptyFlag(room, isDirectRoom, lastEvent),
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
      folders: folders.value,
      ...this.#notificationFlags(roomId)
    })
  }

  /**
   * Only the switches away from their default: a room never set has none of
   * these flags (Desktop and Mobile on, the two others off).
   */
  #notificationFlags(
    roomId: string
  ): Pick<
    RoomFlags,
    | 'followAllThreads'
    | 'badgeEveryMessage'
    | 'desktop'
    | 'mobile'
    | 'suppressRoomMention'
    | 'muteUntil'
  > {
    const { followAllThreads, badgeEveryMessage, desktop, muteUntil } =
      this.#notificationPrefs(roomId)
    return {
      ...(followAllThreads && { followAllThreads }),
      ...(badgeEveryMessage && { badgeEveryMessage }),
      ...(!desktop && { desktop }),
      ...(!this.#mobile(roomId) && { mobile: false }),
      ...(this.#suppress(roomId) && { suppressRoomMention: true }),
      ...(muteUntil !== undefined && { muteUntil })
    }
  }

  /** « Mobile notifications »: saved here, until the sync brings the rule. */
  #mobile(roomId: string): boolean {
    const { value, isEchoed } = localEcho(
      this.#mobileHere.get(roomId),
      readMobilePush(this.#notifications.pushRules(), roomId)
    )
    if (isEchoed) this.#mobileHere.delete(roomId)
    return value
  }

  /** « Suppress @room »: saved here, until the sync brings the rule. */
  #suppress(roomId: string): boolean {
    const { value, isEchoed } = localEcho(
      this.#suppressHere.get(roomId),
      readSuppressRoomMention(this.#notifications.pushRules(), roomId)
    )
    if (isEchoed) this.#suppressHere.delete(roomId)
    return value
  }

  /** The advanced settings of the room: saved here, until the sync echoes them. */
  #notificationPrefs(roomId: string): StoredRoomNotificationPrefs {
    const { value, isEchoed } = localEcho(
      this.#notificationPrefsHere.get(roomId),
      readRoomNotificationPrefs(this.#syncedNotificationPrefs(), roomId),
      sameJson
    )
    if (isEchoed) this.#notificationPrefsHere.delete(roomId)
    return value
  }

  fetchMuteEnds(): Promise<Readonly<Record<string, number>>> {
    const ends = new Map(
      Object.entries(muteEnds(this.#syncedNotificationPrefs()))
    )
    // What was saved here wins until the sync brings it back
    for (const [roomId, { muteUntil }] of this.#notificationPrefsHere) {
      if (muteUntil === undefined) ends.delete(roomId)
      else ends.set(roomId, muteUntil)
    }
    return Promise.resolve(Object.fromEntries(ends))
  }

  #syncedNotificationPrefs(): unknown {
    return this.#client
      .getAccountData(ROOM_NOTIFICATION_PREFS_TYPE)
      ?.getContent()
  }

  /**
   * « Follow every thread » of the room. Read by the notifications of the
   * tab, the activity and the menu of a thread, so that they follow the
   * threads as the unread count does.
   */
  followsAllThreads(roomId: string): boolean {
    return this.#notificationPrefs(roomId).followAllThreads
  }

  /**
   * Each switch saves alone: the phone is a push rule, written only when
   * Mobile changes, the others the account data, written only when one of
   * them changes. A refused rule saves nothing.
   */
  async saveRoomNotificationPrefs(
    roomId: string,
    prefs: RoomNotificationPrefs
  ): Promise<Result<RoomRequestError>> {
    if (prefs.mobile !== this.#mobile(roomId)) {
      const pushed = await this.#notifications.saveMobilePush(
        roomId,
        prefs.mobile
      )
      if (!pushed.ok) return pushed
      this.#mobileHere.set(roomId, prefs.mobile)
      this.#notify()
    }
    if (prefs.suppressRoomMention !== this.#suppress(roomId)) {
      const pushed = await this.#notifications.saveSuppressRoomMention(
        roomId,
        prefs.suppressRoomMention
      )
      if (!pushed.ok) return pushed
      this.#suppressHere.set(roomId, prefs.suppressRoomMention)
      this.#notify()
    }
    return this.#saveStoredPrefs(roomId, prefs)
  }

  async #saveStoredPrefs(
    roomId: string,
    prefs: StoredRoomNotificationPrefs
  ): Promise<Result<RoomRequestError>> {
    let content = withRoomNotificationPrefs(
      this.#syncedNotificationPrefs(),
      roomId,
      prefs
    )
    // As read back, so that the echo compares field by field
    const stored = readRoomNotificationPrefs(content, roomId)
    if (sameJson(stored, this.#notificationPrefs(roomId))) return { ok: true }
    // A save of another room the sync has not brought back yet is kept
    for (const [otherId, other] of this.#notificationPrefsHere) {
      if (otherId !== roomId)
        content = withRoomNotificationPrefs(content, otherId, other)
    }
    try {
      await this.#client.setAccountData(ROOM_NOTIFICATION_PREFS_TYPE, content)
    } catch (error) {
      ignoreExpected(error, 'the result tells the user it was not saved')
      return { ok: false, error: 'request_failed' }
    }
    this.#notificationPrefsHere.set(roomId, stored)
    this.#notify()
    return { ok: true }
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
              this.#isIgnored,
              this.followsAllThreads(roomId)
            )
          }
        : readState
    )
  }

  async fetchRoomReadStates(): Promise<
    readonly {
      roomId: string
      state: RoomReadState | null
      flags: RoomFlags
    }[]
  > {
    const items = await this.fetchRoomList()
    return Promise.all(
      items.map(async ({ room }) => ({
        roomId: room.id,
        state: await this.fetchRoomReadState(room.id),
        flags: await this.fetchRoomFlags(room.id)
      }))
    )
  }
}
