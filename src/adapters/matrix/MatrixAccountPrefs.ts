import {
  PushRuleKind,
  ConditionKind,
  EventType,
  THREAD_RELATION_TYPE,
  type MatrixClient
} from 'matrix-js-sdk'

import { type AccountPrefs } from '@/application/ports/AccountPrefs'
import { type RoomRequestError } from '@/application/ports/ChatRepository'
import { readComposerStyle, type ComposerStyle } from '@/domain/composerStyle'
import { readDeletedChats, type DeletedChats } from '@/domain/deletedChats'
import {
  readDismissedQuestions,
  withDismissedQuestion,
  type DismissedQuestions
} from '@/domain/dismissedQuestions'
import {
  AUTO_TRANSLATE_TYPE,
  COMPOSER_STYLE_TYPE,
  NOTIFICATION_SCHEDULE_TYPE,
  AUTOPLAY_TYPE,
  DELETED_CHATS_TYPE,
  DISMISSED_QUESTIONS_TYPE,
  PERSONALIZED_TYPE,
  FOLDERS_TYPE,
  PRIVATE_RECEIPTS_TYPE,
  QUESTION_POPUPS_TYPE,
  ROOM_NOTIFICATION_PREFS_TYPE,
  SAVED_MESSAGES_TYPE,
  THREAD_PREFS_TYPE,
  THREAD_RULE_PREFIX
} from '@/domain/extensions'
import { readFolders, writeFolders, type Folder } from '@/domain/folders'
import {
  readNotificationSchedule,
  type NotificationSchedule
} from '@/domain/notificationSchedule'
import { readSeenSteps } from '@/domain/personalizedSteps'
import { type Result } from '@/domain/result'
import { readRoomNotificationPrefs } from '@/domain/roomNotificationPrefs'
import {
  readSavedRefs,
  type SavedMessage,
  type SavedRef,
  withSaved
} from '@/domain/savedMessages'
import { readAutoTranslate, type ScribePrompt } from '@/domain/scribe'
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
  readonly #followsAllThreads: (roomId: string) => boolean

  constructor(
    client: MatrixClient,
    notify: () => void,
    /** « Follow every thread » of a room; by default, as the sync holds it. */
    followsAllThreads: (roomId: string) => boolean = roomId =>
      readRoomNotificationPrefs(
        client.getAccountData(ROOM_NOTIFICATION_PREFS_TYPE)?.getContent(),
        roomId
      ).followAllThreads
  ) {
    this.#client = client
    this.#notify = notify
    this.#followsAllThreads = followsAllThreads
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
      this.#client.getAccountData(SAVED_MESSAGES_TYPE)?.getContent()
    )
    const { value, isEchoed } = localEcho(this.#savedHere, synced, sameJson)
    if (isEchoed) this.#savedHere = undefined
    return value
  }

  /** What was just chosen here, shown before the sync echoes it. */
  #prefsHere: ThreadPrefEntry[] | undefined

  #prefEntries(): ThreadPrefEntry[] {
    const synced = readThreadPrefs(
      this.#client.getAccountData(THREAD_PREFS_TYPE)?.getContent()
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
    // In a room that follows every thread, one the user never wrote in can be
    // unfollowed: the menu offers it to a followed thread only
    const followsAll = this.#followsAllThreads(roomId)
    const state =
      room && userId
        ? readThreadStates(
            room,
            userId,
            undefined,
            prefs,
            undefined,
            followsAll
          ).find(thread => thread.threadId === threadId)
        : undefined
    return Promise.resolve(
      // A thread the SDK does not hold yet: the choice, or not followed
      state
        ? {
            isFollowing: state.isParticipating,
            isMuted: state.isMuted ?? false
          }
        : resolveThreadFollow(false, prefs.get(threadId), followsAll)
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
    const ruleId = `${THREAD_RULE_PREFIX}${threadId}`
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
      await this.#client.setAccountData(THREAD_PREFS_TYPE, { threads: entries })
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
      await this.#client.setAccountData(SAVED_MESSAGES_TYPE, { messages: refs })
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
      this.#client.getAccountData(PRIVATE_RECEIPTS_TYPE)?.getContent()
        .enabled === true
    )
  }

  async savePrivateReceipts(
    isPrivate: boolean
  ): Promise<Result<RoomRequestError>> {
    try {
      await this.#client.setAccountData(PRIVATE_RECEIPTS_TYPE, {
        enabled: isPrivate
      })
    } catch {
      return { ok: false, error: 'request_failed' }
    }
    return { ok: true }
  }

  /** What was just chosen here, shown before the sync echoes it. */
  #autoplayHere: boolean | undefined

  fetchAutoplay(): Promise<boolean | null> {
    const enabled: unknown = this.#client
      .getAccountData(AUTOPLAY_TYPE)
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
      await this.#client.setAccountData(AUTOPLAY_TYPE, { enabled: isAutoplay })
    } catch {
      return { ok: false, error: 'request_failed' }
    }
    this.#autoplayHere = isAutoplay
    this.#notify()
    return { ok: true }
  }

  /** As `#autoplayHere`: what was just chosen here, before the sync echoes it. */
  #autoTranslateHere: ScribePrompt | null | undefined

  fetchAutoTranslate(): Promise<ScribePrompt | null> {
    const synced = readAutoTranslate(
      this.#client.getAccountData(AUTO_TRANSLATE_TYPE)?.getContent()
    )
    const { value, isEchoed } = localEcho(this.#autoTranslateHere, synced)
    if (isEchoed) this.#autoTranslateHere = undefined
    return Promise.resolve(value)
  }

  async saveAutoTranslate(
    prompt: ScribePrompt | null
  ): Promise<Result<RoomRequestError>> {
    try {
      await this.#client.setAccountData(
        AUTO_TRANSLATE_TYPE,
        prompt === null ? { enabled: false } : { enabled: true, prompt }
      )
      // eslint-disable-next-line no-restricted-syntax -- expected: the result tells the user it was not saved
    } catch {
      return { ok: false, error: 'request_failed' }
    }
    this.#autoTranslateHere = prompt
    this.#notify()
    return { ok: true }
  }

  /** As `#autoplayHere`: what was just chosen here, before the sync echoes it. */
  #composerStyleHere: ComposerStyle | undefined

  fetchComposerStyle(): Promise<ComposerStyle> {
    const synced = readComposerStyle(
      this.#client.getAccountData(COMPOSER_STYLE_TYPE)?.getContent()
    )
    const { value, isEchoed } = localEcho(this.#composerStyleHere, synced)
    if (isEchoed) this.#composerStyleHere = undefined
    return Promise.resolve(value)
  }

  async saveComposerStyle(
    style: ComposerStyle
  ): Promise<Result<RoomRequestError>> {
    try {
      await this.#client.setAccountData(COMPOSER_STYLE_TYPE, { style })
      // eslint-disable-next-line no-restricted-syntax -- expected: the result tells the user it was not saved
    } catch {
      return { ok: false, error: 'request_failed' }
    }
    this.#composerStyleHere = style
    this.#notify()
    return { ok: true }
  }

  /** As `#autoplayHere`: what was just saved here, before the sync echoes it. */
  #notificationScheduleHere: NotificationSchedule | undefined

  fetchNotificationSchedule(): Promise<NotificationSchedule | null> {
    const synced = readNotificationSchedule(
      this.#client.getAccountData(NOTIFICATION_SCHEDULE_TYPE)?.getContent()
    )
    const { value, isEchoed } = localEcho(
      this.#notificationScheduleHere,
      synced,
      sameJson
    )
    if (isEchoed) this.#notificationScheduleHere = undefined
    return Promise.resolve(value)
  }

  saveNotificationSchedule(
    schedule: NotificationSchedule
  ): Promise<Result<RoomRequestError>> {
    return this.#client
      .setAccountData(NOTIFICATION_SCHEDULE_TYPE, schedule)
      .then(
        (): Result<RoomRequestError> => {
          this.#notificationScheduleHere = schedule
          this.#notify()
          return { ok: true }
        },
        (error: unknown): Result<RoomRequestError> => {
          // The result tells the user; the cause stays readable in the console
          console.warn('notification schedule not saved', error)
          return { ok: false, error: 'request_failed' }
        }
      )
  }

  // Right after a reload the first sync has not brought the account data
  // yet: the server is asked, so that « nothing seen » is never guessed
  async fetchPersonalizedSteps(): Promise<string[]> {
    return readSeenSteps(
      await this.#client.getAccountDataFromServer(PERSONALIZED_TYPE)
    )
  }

  async savePersonalizedSteps(
    seen: string[]
  ): Promise<Result<RoomRequestError>> {
    try {
      await this.#client.setAccountData(PERSONALIZED_TYPE, { seen })
      // eslint-disable-next-line no-restricted-syntax -- expected: the dialog is shown again on the next visit
    } catch {
      return { ok: false, error: 'request_failed' }
    }
    return { ok: true }
  }

  // `setAccountData` resolves once the sync brought the write back: no local
  // echo, which would shadow what another device writes after us.
  fetchDismissedQuestions(): Promise<DismissedQuestions> {
    return Promise.resolve(
      readDismissedQuestions(
        this.#client.getAccountData(DISMISSED_QUESTIONS_TYPE)?.getContent()
      )
    )
  }

  /** Saves wait for each other: two quick closes both persist. */
  #dismissals: Promise<unknown> = Promise.resolve()

  // Account data has no compare-and-set: another device writing at the same
  // moment can still lose an id (accepted, D-dismissed-questions)
  saveDismissedQuestion(
    id: string,
    closesAt: number
  ): Promise<Result<RoomRequestError>> {
    const run = async (): Promise<Result<RoomRequestError>> => {
      const next = withDismissedQuestion(
        await this.fetchDismissedQuestions(),
        id,
        closesAt,
        Date.now()
      )
      try {
        await this.#client.setAccountData(DISMISSED_QUESTIONS_TYPE, next)
        // eslint-disable-next-line no-restricted-syntax -- expected: the result tells the user it was not saved
      } catch {
        return { ok: false, error: 'request_failed' }
      }
      this.#notify()
      return { ok: true }
    }
    const result = this.#dismissals.then(run)
    this.#dismissals = result
    return result
  }

  fetchQuestionPopups(): Promise<boolean | null> {
    const enabled: unknown = this.#client
      .getAccountData(QUESTION_POPUPS_TYPE)
      ?.getContent().enabled
    return Promise.resolve(typeof enabled === 'boolean' ? enabled : null)
  }

  async saveQuestionPopups(
    isEnabled: boolean
  ): Promise<Result<RoomRequestError>> {
    try {
      await this.#client.setAccountData(QUESTION_POPUPS_TYPE, {
        enabled: isEnabled
      })
      // eslint-disable-next-line no-restricted-syntax -- expected: the result tells the user it was not saved
    } catch {
      return { ok: false, error: 'request_failed' }
    }
    this.#notify()
    return { ok: true }
  }

  /** What was just deleted here, shown before the sync echoes it. */
  #deletedHere: DeletedChats | undefined

  fetchDeletedChats(): Promise<DeletedChats> {
    const synced = readDeletedChats(
      this.#client.getAccountData(DELETED_CHATS_TYPE)?.getContent()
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
      await this.#client.setAccountData(DELETED_CHATS_TYPE, next)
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
      this.#client.getAccountData(FOLDERS_TYPE)?.getContent()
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
      await this.#client.setAccountData(FOLDERS_TYPE, content)
    } catch {
      return { ok: false, error: 'request_failed' }
    }
    // As the sync will bring it back
    this.#foldersHere = readFolders(content)
    this.#notify()
    return { ok: true }
  }
}
