import {
  PushRuleKind,
  ConditionKind,
  EventType,
  THREAD_RELATION_TYPE,
  type MatrixClient
} from 'matrix-js-sdk'

import { type AccountPrefs } from '@/application/ports/AccountPrefs'
import { type RoomRequestError } from '@/application/ports/ChatRepository'
import { readDeletedChats, type DeletedChats } from '@/domain/deletedChats'
import { readFolders, writeFolders, type Folder } from '@/domain/folders'
import { type Result } from '@/domain/result'
import {
  readSavedRefs,
  type SavedMessage,
  type SavedRef,
  withSaved
} from '@/domain/savedMessages'
import {
  readThreadPrefs,
  resolveThreadFollow,
  withThreadPref,
  type ThreadFollow,
  type ThreadPref,
  type ThreadPrefEntry
} from '@/domain/threadFollow'

import { isShownMessage } from './isShownMessage'
import { localEcho, sameJson } from './localEcho'
import { toMessage } from './readMessages'
import { readThreadStates } from './readThreadStates'

/** Whether the receipts of the user are private (`enabled`, D55). */
const PRIVATE_RECEIPTS_TYPE = 'app.twake.chat.private_receipts'
/** Whether animated images play by themselves (`enabled`, D227). */
const AUTOPLAY_TYPE = 'app.twake.chat.autoplay'
/** The messages the user saved, ids only (`messages`, D59). */
const SAVED_MESSAGES_TYPE = 'app.twake.chat.saved_messages'
/** The chats the user deleted for themselves (`{ [roomId]: { before_ts } }`, D186). */
const DELETED_CHATS_TYPE = 'app.twake.chat.deleted_chats'
/** The folders of the user, in order: kinds, exclusions, emoji, colour (D348). */
const FOLDERS_TYPE = 'app.twake.chat.folders'
/** What the user chose for threads: follow, unfollow, mute (D60). */
const THREAD_PREFS_TYPE = 'app.twake.chat.thread_prefs'

/**
 * The ignored users as the account data holds them. Another client may have
 * written `ignored_users` as a string or an array: only the keys of a plain
 * object that look like a Matrix id count.
 */
export function readIgnoredUsers(client: MatrixClient): readonly string[] {
  const content = client.getAccountData(EventType.IgnoredUserList)?.getContent<{
    ignored_users?: unknown
  }>()
  const list = content?.ignored_users
  if (typeof list !== 'object' || list === null || Array.isArray(list))
    return []
  return Object.keys(list).filter(id => /^@[^:\s]+:\S+$/.test(id))
}

/**
 * What the user keeps in the account data: ignored users, saved messages,
 * thread choices, private receipts. Each is shown as chosen here until the
 * sync echoes it.
 */
export class MatrixAccountPrefs implements AccountPrefs {
  readonly #client: MatrixClient
  readonly #notify: () => void

  constructor(client: MatrixClient, notify: () => void) {
    this.#client = client
    this.#notify = notify
  }

  /** The list chosen here, shown before the sync brings it back. */
  #ignored: readonly string[] | undefined

  fetchIgnoredUsers(): Promise<readonly string[]> {
    const synced = readIgnoredUsers(this.#client)
    // Compared without order
    const { value, isEchoed } = localEcho<readonly string[]>(
      this.#ignored,
      synced,
      (a, b) => a.length === b.length && a.every(id => b.includes(id))
    )
    if (isEchoed) this.#ignored = undefined
    return Promise.resolve(value)
  }

  isIgnored(userId: string): boolean {
    return (this.#ignored ?? readIgnoredUsers(this.#client)).includes(userId)
  }

  async saveIgnoredUser(
    userId: string,
    isIgnored: boolean
  ): Promise<Result<'request_failed'>> {
    const others = (await this.fetchIgnoredUsers()).filter(id => id !== userId)
    const next = isIgnored ? [...others, userId] : others
    try {
      // The server stops sending their events; those held are hidden here
      await this.#client.setIgnoredUsers(next)
    } catch {
      return { ok: false, error: 'request_failed' }
    }
    this.#ignored = next
    this.#notify()
    return { ok: true }
  }

  /** What was just saved here, shown before the sync echoes it. */
  #savedHere: SavedRef[] | undefined

  #savedRefs(): SavedRef[] {
    const synced = readSavedRefs(
      this.#client.getAccountData(SAVED_MESSAGES_TYPE as never)?.getContent()
    )
    const { value, isEchoed } = localEcho(this.#savedHere, synced, sameJson)
    if (isEchoed) this.#savedHere = undefined
    return value
  }

  /** What was just chosen here, shown before the sync echoes it. */
  #prefsHere: ThreadPrefEntry[] | undefined

  #prefEntries(): ThreadPrefEntry[] {
    const synced = readThreadPrefs(
      this.#client.getAccountData(THREAD_PREFS_TYPE as never)?.getContent()
    )
    const { value, isEchoed } = localEcho(this.#prefsHere, synced, sameJson)
    if (isEchoed) this.#prefsHere = undefined
    return value
  }

  threadPrefs(roomId: string): Map<string, ThreadPref> {
    return new Map(
      this.#prefEntries()
        .filter(entry => entry.roomId === roomId)
        .map(entry => [entry.threadId, entry.pref])
    )
  }

  fetchThreadFollow(roomId: string, threadId: string): Promise<ThreadFollow> {
    const room = this.#client.getRoom(roomId)
    const userId = this.#client.getUserId()
    const prefs = this.threadPrefs(roomId)
    const state =
      room && userId
        ? readThreadStates(room, userId, undefined, prefs).find(
            thread => thread.threadId === threadId
          )
        : undefined
    return Promise.resolve(
      // A thread the SDK does not hold yet: the choice, or not followed
      state
        ? {
            isFollowing: state.isParticipating,
            isMuted: state.isMuted ?? false
          }
        : resolveThreadFollow(false, prefs.get(threadId))
    )
  }

  async saveThreadPref(
    roomId: string,
    threadId: string,
    pref: ThreadPref
  ): Promise<Result<RoomRequestError>> {
    const entries = withThreadPref(this.#prefEntries(), roomId, threadId, pref)
    // The mute is a push rule of its own, so that the server and the other
    // clients stay silent too; the rule is the id of the thread root
    const ruleId = `app.twake.chat.thread.${threadId}`
    try {
      await this.#client
        .deletePushRule('global', PushRuleKind.Override, ruleId)
        .catch(() => undefined)
      if (pref === 'mute') {
        await this.#client.addPushRule(
          'global',
          PushRuleKind.Override,
          ruleId,
          {
            actions: [],
            conditions: [
              {
                kind: ConditionKind.EventMatch,
                key: 'room_id',
                pattern: roomId
              },
              {
                kind: ConditionKind.EventPropertyIs,
                key: 'content.m\\.relates_to.rel_type',
                value: THREAD_RELATION_TYPE.name
              },
              {
                kind: ConditionKind.EventPropertyIs,
                key: 'content.m\\.relates_to.event_id',
                value: threadId
              }
            ]
          }
        )
      }
      await this.#client.setAccountData(
        THREAD_PREFS_TYPE as never,
        { threads: entries } as never
      )
    } catch {
      return { ok: false, error: 'request_failed' }
    }
    this.#prefsHere = entries
    this.#notify()
    return { ok: true }
  }

  fetchSavedMessages(): Promise<readonly SavedMessage[]> {
    const userId = this.#client.getUserId() ?? ''
    return Promise.resolve(
      this.#savedRefs().map(ref => {
        const room = this.#client.getRoom(ref.roomId)
        const event = room?.findEventById(ref.eventId)
        return {
          ...ref,
          roomName: room?.name ?? '',
          message:
            room && event && isShownMessage(event)
              ? toMessage(event, room, userId, null)
              : null
        }
      })
    )
  }

  async saveSavedMessage(
    roomId: string,
    messageId: string,
    isSaved: boolean
  ): Promise<Result<RoomRequestError>> {
    const refs = withSaved(
      this.#savedRefs(),
      roomId,
      messageId,
      isSaved,
      Date.now()
    )
    try {
      await this.#client.setAccountData(
        SAVED_MESSAGES_TYPE as never,
        { messages: refs } as never
      )
    } catch {
      return { ok: false, error: 'request_failed' }
    }
    this.#savedHere = refs
    this.#notify()
    return { ok: true }
  }

  /** In the account data, so that it follows the user from device to device. */
  fetchPrivateReceipts(): Promise<boolean> {
    return Promise.resolve(this.isPrivateReceipts())
  }

  isPrivateReceipts(): boolean {
    return (
      this.#client.getAccountData(PRIVATE_RECEIPTS_TYPE as never)?.getContent()
        .enabled === true
    )
  }

  async savePrivateReceipts(
    isPrivate: boolean
  ): Promise<Result<RoomRequestError>> {
    try {
      await this.#client.setAccountData(
        PRIVATE_RECEIPTS_TYPE as never,
        { enabled: isPrivate } as never
      )
    } catch {
      return { ok: false, error: 'request_failed' }
    }
    return { ok: true }
  }

  /** What was just chosen here, shown before the sync echoes it. */
  #autoplayHere: boolean | undefined

  fetchAutoplay(): Promise<boolean | null> {
    const enabled: unknown = this.#client
      .getAccountData(AUTOPLAY_TYPE as never)
      ?.getContent().enabled
    const synced = typeof enabled === 'boolean' ? enabled : null
    const { value, isEchoed } = localEcho<boolean | null>(
      this.#autoplayHere,
      synced
    )
    if (isEchoed) this.#autoplayHere = undefined
    return Promise.resolve(value)
  }

  async saveAutoplay(isAutoplay: boolean): Promise<Result<RoomRequestError>> {
    try {
      await this.#client.setAccountData(
        AUTOPLAY_TYPE as never,
        { enabled: isAutoplay } as never
      )
    } catch {
      return { ok: false, error: 'request_failed' }
    }
    this.#autoplayHere = isAutoplay
    this.#notify()
    return { ok: true }
  }

  /** What was just deleted here, shown before the sync echoes it. */
  #deletedHere: DeletedChats | undefined

  fetchDeletedChats(): Promise<DeletedChats> {
    const synced = readDeletedChats(
      this.#client.getAccountData(DELETED_CHATS_TYPE as never)?.getContent()
    )
    const { value, isEchoed } = localEcho(this.#deletedHere, synced, sameJson)
    if (isEchoed) this.#deletedHere = undefined
    return Promise.resolve(value)
  }

  async saveDeletedChat(
    roomId: string,
    beforeTs: number
  ): Promise<Result<RoomRequestError>> {
    return this.#writeDeletedChats({
      ...(await this.fetchDeletedChats()),
      [roomId]: { before_ts: beforeTs }
    })
  }

  async removeDeletedChat(roomId: string): Promise<Result<RoomRequestError>> {
    return this.#writeDeletedChats(
      Object.fromEntries(
        Object.entries(await this.fetchDeletedChats()).filter(
          ([id]) => id !== roomId
        )
      )
    )
  }

  async #writeDeletedChats(
    next: DeletedChats
  ): Promise<Result<RoomRequestError>> {
    try {
      await this.#client.setAccountData(
        DELETED_CHATS_TYPE as never,
        next as never
      )
    } catch {
      return { ok: false, error: 'request_failed' }
    }
    this.#deletedHere = next
    this.#notify()
    return { ok: true }
  }

  /** What was just saved here, shown before the sync echoes it. */
  #foldersHere: Folder[] | undefined

  fetchFolders(): Promise<readonly Folder[]> {
    const synced = readFolders(
      this.#client.getAccountData(FOLDERS_TYPE as never)?.getContent()
    )
    const { value, isEchoed } = localEcho(this.#foldersHere, synced, sameJson)
    if (isEchoed) this.#foldersHere = undefined
    return Promise.resolve(value)
  }

  async saveFolders(
    folders: readonly Folder[]
  ): Promise<Result<RoomRequestError>> {
    const content = writeFolders(folders)
    try {
      await this.#client.setAccountData(FOLDERS_TYPE as never, content as never)
    } catch {
      return { ok: false, error: 'request_failed' }
    }
    // As the sync will bring it back
    this.#foldersHere = readFolders(content)
    this.#notify()
    return { ok: true }
  }
}
