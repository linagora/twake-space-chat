import { type BotScopes } from '@/domain/botScopes'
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

export interface AccountPrefs {
  fetchThreadFollow(roomId: string, threadId: string): Promise<ThreadFollow>
  saveThreadPref(
    roomId: string,
    threadId: string,
    pref: ThreadPref
  ): Promise<Result<RoomRequestError>>
  fetchSavedMessages(): Promise<readonly SavedMessage[]>
  saveSavedMessage(
    roomId: string,
    messageId: string,
    isSaved: boolean
  ): Promise<Result<RoomRequestError>>
  fetchPrivateReceipts(): Promise<boolean>
  savePrivateReceipts(isPrivate: boolean): Promise<Result<RoomRequestError>>
  fetchAutoplay(): Promise<boolean | null>
  saveAutoplay(isAutoplay: boolean): Promise<Result<RoomRequestError>>
  fetchAutoTranslate(): Promise<ScribePrompt | null>
  saveAutoTranslate(
    prompt: ScribePrompt | null
  ): Promise<Result<RoomRequestError>>
  fetchComposerStyle(): Promise<ComposerStyle>
  saveComposerStyle(style: ComposerStyle): Promise<Result<RoomRequestError>>
  fetchNotificationSchedule(): Promise<NotificationSchedule | null>
  saveNotificationSchedule(
    schedule: NotificationSchedule
  ): Promise<Result<RoomRequestError>>
  fetchPersonalizedSteps(): Promise<string[]>
  savePersonalizedSteps(seen: string[]): Promise<Result<RoomRequestError>>
  fetchDismissedQuestions(): Promise<DismissedQuestions>
  saveDismissedQuestion(
    id: string,
    closesAt: number
  ): Promise<Result<RoomRequestError>>
  fetchQuestionPopups(): Promise<boolean | null>
  saveQuestionPopups(isEnabled: boolean): Promise<Result<RoomRequestError>>
  fetchDeletedChats(): Promise<DeletedChats>
  saveDeletedChat(
    roomId: string,
    beforeTs: number
  ): Promise<Result<RoomRequestError>>
  removeDeletedChat(roomId: string): Promise<Result<RoomRequestError>>
  fetchFolders(): Promise<readonly Folder[]>
  saveFolders(folders: readonly Folder[]): Promise<Result<RoomRequestError>>
  fetchBotScopes(): Promise<BotScopes>
  saveBotScopes(scopes: BotScopes): Promise<Result<RoomRequestError>>
}
