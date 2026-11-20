import { type ComposerStyle } from '@/domain/composerStyle'
import { type DeletedChats } from '@/domain/deletedChats'
import { type DismissedQuestions } from '@/domain/dismissedQuestions'
import { type Folder } from '@/domain/folders'
import { type NotificationSchedule } from '@/domain/notificationSchedule'
import { type Result } from '@/domain/result'
import { type SavedMessage } from '@/domain/savedMessages'
import { type ScribePrompt } from '@/domain/scribe'
import { type ThreadFollow, type ThreadPref } from '@/domain/threadFollow'

import { type RoomRequestError } from './ChatRepository'

/** What the user keeps in the account data: threads followed, saved messages, private receipts. */
export interface AccountPrefs {
  /** Whether the user follows a thread, and whether it is muted (D60). */
  fetchThreadFollow(roomId: string, threadId: string): Promise<ThreadFollow>
  saveThreadPref(
    roomId: string,
    threadId: string,
    pref: ThreadPref
  ): Promise<Result<RoomRequestError>>
  /**
   * The messages the user saved (account data, ids only), newest first, each
   * with the message when the history held here has it (D59).
   */
  fetchSavedMessages(): Promise<readonly SavedMessage[]>
  saveSavedMessage(
    roomId: string,
    messageId: string,
    isSaved: boolean
  ): Promise<Result<RoomRequestError>>
  /** Read receipts sent as private (`m.read.private`): nobody sees them. */
  fetchPrivateReceipts(): Promise<boolean>
  savePrivateReceipts(isPrivate: boolean): Promise<Result<RoomRequestError>>
  /** Animated images play by themselves; null while the user never chose. */
  fetchAutoplay(): Promise<boolean | null>
  saveAutoplay(isAutoplay: boolean): Promise<Result<RoomRequestError>>
  /**
   * The language the Scribe translates the messages of others into by
   * itself; null: off, the default (D617).
   */
  fetchAutoTranslate(): Promise<ScribePrompt | null>
  /** Null turns the automatic translation off. */
  saveAutoTranslate(
    prompt: ScribePrompt | null
  ): Promise<Result<RoomRequestError>>
  /** The composer of the account, on every device; the new one by default (D681). */
  fetchComposerStyle(): Promise<ComposerStyle>
  saveComposerStyle(style: ComposerStyle): Promise<Result<RoomRequestError>>
  /**
   * When the user is told, on every device (D761); null: none. Written only:
   * a module of Synapse turns the master push rule on outside the hours.
   */
  fetchNotificationSchedule(): Promise<NotificationSchedule | null>
  saveNotificationSchedule(
    schedule: NotificationSchedule
  ): Promise<Result<RoomRequestError>>
  /** The steps of the first-run dialog seen on any browser, by id; none until one is. */
  fetchPersonalizedSteps(): Promise<string[]>
  savePersonalizedSteps(seen: string[]): Promise<Result<RoomRequestError>>
  /** The questions of the assistant closed on their card, by id (D193). */
  fetchDismissedQuestions(): Promise<DismissedQuestions>
  saveDismissedQuestion(
    id: string,
    closesAt: number
  ): Promise<Result<RoomRequestError>>
  /** The questions float over the app; null while the user never chose (on). */
  fetchQuestionPopups(): Promise<boolean | null>
  saveQuestionPopups(isEnabled: boolean): Promise<Result<RoomRequestError>>
  /** The chats the user deleted for themselves, by room (D186). */
  fetchDeletedChats(): Promise<DeletedChats>
  /** Hides the history of the room up to `beforeTs`, and the room until a newer message. */
  saveDeletedChat(
    roomId: string,
    beforeTs: number
  ): Promise<Result<RoomRequestError>>
  /** Brings the history and the room back: the deletion is undone. */
  removeDeletedChat(roomId: string): Promise<Result<RoomRequestError>>
  /**
   * The folders of the user in their order, with their kinds of chats,
   * exclusions, emoji and colour (D348); the chats picked one by one are tags.
   */
  fetchFolders(): Promise<readonly Folder[]>
  saveFolders(folders: readonly Folder[]): Promise<Result<RoomRequestError>>
}
