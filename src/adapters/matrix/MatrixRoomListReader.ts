import {
  EventType,
  ThreadEvent,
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
import {
  type RoomListChanges,
  type RoomListFeed,
  type RoomListRow,
  type RoomListVersion
} from '@/application/ports/RoomListFeed'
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
import { RoomRows } from './RoomRows'
import { nextCallTurn } from './callRing'
import { localEcho, sameJson } from './localEcho'
import {
  getSpaceRooms,
  indexParentSpaces,
  type SlidingSyncRoomSnapshot
} from './normalizeSlidingSyncRoom'
import { readMainState } from './readMainState'
import {
  fetchLastMessage,
  hasHistoryBeyond,
  readReplacementRoom
} from './readMessages'
import { readThreadStates } from './readThreadStates'
import {
  FOLDER_TAG_PREFIX,
  MARKED_UNREAD_TYPES,
  MATRIX_TAGS,
  directUserByRoom,
  addDirectRoom,
  readDirectRooms,
  readDirectFromInvite,
  readDirectFromInvites,
  readMobilePush,
  readSuppressRoomMention,
  readNotificationLevel,
  readRoomFolders,
  readRoomTag
} from './roomFlags'
import { readRoomListItem } from './roomListItem'

export const ROOM_LIST = 'all'
export const ROOM_LIST_STEP = 100
export { ROOM_LIST_AUTO_MAX }
const ROOM_LIST_STEP_DELAY_MS = 250

export class MatrixRoomListReader implements RoomList, RoomListFeed {
  readonly #client: MatrixClient
  readonly #slidingSync: SlidingSync
  readonly #snapshots: ReadonlyMap<string, SlidingSyncRoomSnapshot>
  readonly #notifications: MatrixNotificationSettings
  readonly #readMarks: ReadonlyMap<string, ReadonlyMap<string, string>>
  readonly #threadPrefs: (roomId: string) => Map<string, ThreadPref>
  readonly #isIgnored: (userId: string) => boolean
  readonly #notify: () => void
  readonly #isRoomOpening: () => boolean
  #step: 'idle' | 'waiting' | 'sent' = 'idle'
  readonly #tags = new Map<string, RoomTag | null>()
  readonly #folders = new Map<string, string[]>()
  readonly #markedUnread = new Map<string, boolean>()
  readonly #notificationPrefsHere = new Map<
    string,
    StoredRoomNotificationPrefs
  >()
  readonly #mobileHere = new Map<string, boolean>()
  readonly #suppressHere = new Map<string, boolean>()
  readonly #lastBeyondSync = new Map<string, MatrixEvent | null>()
  #lastBeyondSyncQueue = Promise.resolve()
  readonly #rows: RoomRows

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
    this.#rows = this.#watchRows()
  }

  saveMoreRooms(): Promise<boolean> {
    const { end, total } = this.#window()
    if (end + 1 >= total) return Promise.resolve(false)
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

  isWidening(): boolean {
    return this.#step !== 'idle'
  }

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
    const directRoomIds = this.directRoomIds()
    const readItem = this.#itemReader(roomId => directRoomIds.has(roomId))
    return Promise.resolve(this.#listedRoomIds().map(readItem))
  }

  fetchRoomListChanges(
    since: RoomListVersion | null
  ): Promise<RoomListChanges> {
    return Promise.resolve(this.#rows.fetchChanges(since))
  }

  dropRows(roomId?: string): void {
    this.#rows.drop(roomId)
  }

  #watchRows(): RoomRows {
    const threads = [
      ThreadEvent.New,
      ThreadEvent.Update,
      ThreadEvent.NewReply,
      ThreadEvent.Delete
    ] as const
    const watched = new WeakSet<ClientRoom>()
    const watch = (room: ClientRoom): void => {
      if (watched.has(room)) return
      watched.add(room)
      for (const name of threads)
        room.on(name, () => {
          this.dropRows(room.roomId)
        })
    }
    return new RoomRows({
      roomIds: () => this.#listedRoomIds(),
      accountInputs: () => [
        this.#client.pushRules,
        this.#client.getAccountData(EventType.PushRules),
        this.#client.getAccountData(EventType.Direct),
        this.#client.getAccountData(EventType.IgnoredUserList),
        this.#client.getAccountData(ROOM_NOTIFICATION_PREFS_TYPE)
      ],
      roomInputs: () => {
        const parentsOf = indexParentSpaces(this.#snapshots)
        return roomId => {
          const room = this.#client.getRoom(roomId)
          const timeline = room?.getLiveTimeline()
          return [
            room,
            timeline,
            timeline?.getEvents().length,
            this.#snapshots.get(roomId),
            parentsOf(roomId).join(' ')
          ]
        }
      },
      readRow: () => {
        const direct = directUserByRoom(readDirectRooms(this.#client))
        const readItem = this.#itemReader(
          roomId => direct.has(roomId) || this.#isInvitedDirect(roomId)
        )
        return roomId => {
          const room = this.#client.getRoom(roomId)
          if (room) watch(room)
          return {
            row: {
              item: readItem(roomId),
              readState: this.#readStateAndFlags(roomId)
            },
            until: room ? nextCallTurn(room, Date.now()) : Infinity
          }
        }
      }
    })
  }

  #isInvitedDirect(roomId: string): boolean {
    const room = this.#client.getRoom(roomId)
    const other = room
      ? readDirectFromInvite(room, this.#client.getUserId())
      : undefined
    if (other === undefined) return false
    this.#repairDirect([[roomId, other]])
    return true
  }

  // Invitations are listed apart (RoomManagement), left rooms not at all
  #listedRoomIds(): string[] {
    return [...this.#snapshots.keys()].filter(roomId => {
      const room = this.#client.getRoom(roomId)
      const membership = room?.getMyMembership()
      if (membership !== undefined && membership !== 'join') return false
      const next = room ? readReplacementRoom(room) : null
      return (
        next === null ||
        this.#client.getRoom(next)?.getMyMembership() !== 'join'
      )
    })
  }

  #itemReader(
    isDirect: (roomId: string) => boolean
  ): (roomId: string) => RoomListItem {
    const directUsers = directUserByRoom(readDirectRooms(this.#client))
    const parentsOf = indexParentSpaces(this.#snapshots)
    return roomId => {
      const snapshot = this.#snapshots.get(roomId)
      if (!snapshot) throw new Error('A listed room has no snapshot')
      return readRoomListItem(this.#client.getRoom(roomId), snapshot, {
        client: this.#client,
        isIgnored: this.#isIgnored,
        isDirect: isDirect(roomId) || snapshot.room.kind === 'direct',
        knownPeer: directUsers.get(roomId),
        parentSpaceIds: parentsOf(roomId),
        lastMessageBeyondSync: room => this.#lastMessageBeyondSync(room)
      })
    }
  }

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

  readonly #repaired = new Set<string>()

  #repairDirect(missing: readonly (readonly [string, string])[]): void {
    const fresh = missing.filter(([roomId]) => !this.#repaired.has(roomId))
    for (const [roomId] of fresh) this.#repaired.add(roomId)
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
    return Promise.resolve(this.#flags(roomId))
  }

  #flags(roomId: string): RoomFlags {
    const room = this.#client.getRoom(roomId)
    const marked = MARKED_UNREAD_TYPES.map(type =>
      room?.getAccountData(type)?.getContent()
    ).find(content => content !== undefined)
    const synced = marked?.unread === true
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
    return {
      notificationLevel: readNotificationLevel(
        this.#notifications.pushRules(),
        roomId
      ),
      isMarkedUnread: markedUnread.value,
      tag: tag.value,
      folders: folders.value,
      ...this.#notificationFlags(roomId)
    }
  }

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

  #mobile(roomId: string): boolean {
    const { value, isEchoed } = localEcho(
      this.#mobileHere.get(roomId),
      readMobilePush(this.#notifications.pushRules(), roomId)
    )
    if (isEchoed) this.#mobileHere.delete(roomId)
    return value
  }

  #suppress(roomId: string): boolean {
    const { value, isEchoed } = localEcho(
      this.#suppressHere.get(roomId),
      readSuppressRoomMention(this.#notifications.pushRules(), roomId)
    )
    if (isEchoed) this.#suppressHere.delete(roomId)
    return value
  }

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

  followsAllThreads(roomId: string): boolean {
    return this.#notificationPrefs(roomId).followAllThreads
  }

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
    const stored = readRoomNotificationPrefs(content, roomId)
    if (sameJson(stored, this.#notificationPrefs(roomId))) return { ok: true }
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
    return Promise.resolve(this.#readState(roomId))
  }

  #readState(roomId: string): RoomReadState | null {
    const readState = this.#snapshots.get(roomId)?.readState
    const room = this.#client.getRoom(roomId)
    const userId = this.#client.getUserId()
    if (!readState) return null
    return room && userId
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
  }

  #readStateAndFlags(roomId: string): RoomListRow['readState'] {
    return {
      roomId,
      state: this.#readState(roomId),
      flags: this.#flags(roomId)
    }
  }

  fetchRoomReadStates(): Promise<readonly RoomListRow['readState'][]> {
    return Promise.resolve(
      this.#listedRoomIds().map(roomId => this.#readStateAndFlags(roomId))
    )
  }
}
