import { type AccountPrefs } from '@/application/ports/AccountPrefs'
import {
  type ChatRepository,
  type AttachmentContentResult,
  type FetchOlderMessagesError,
  type LinkPreview,
  type MediaAuth,
  type MediaContent,
  type RoomListItem,
  type SyncState,
  type RoomRequestError,
  type SendAttachmentError,
  type SaveReadReceiptsError,
  type OutgoingMessageOptions,
  type SendMessageError,
  type SendMessageResult,
  type TypingPerson,
  type Change
} from '@/application/ports/ChatRepository'
import {
  type MessageSender,
  type SendUploadedError,
  type UploadAttachmentResult,
  type UploadedAttachment
} from '@/application/ports/MessageSender'
import { type NotificationRules } from '@/application/ports/NotificationRules'
import {
  type RoomList,
  type RoomListProgress
} from '@/application/ports/RoomList'
import { type Timelines } from '@/application/ports/Timelines'
import {
  type ActivityMention,
  type ActivityMissedCall,
  type ActivityReaction,
  type ActivityThread
} from '@/domain/activity'
import {
  computeAttachmentKind,
  type AttachmentUpload,
  type UploadProgress
} from '@/domain/attachment'
import { type BotCommand } from '@/domain/botCommand'
import { readComposerStyle, type ComposerStyle } from '@/domain/composerStyle'
import { type BotScopes } from '@/domain/botScopes'
import { type DeletedChats } from '@/domain/deletedChats'
import {
  withDismissedQuestion,
  type DismissedQuestions
} from '@/domain/dismissedQuestions'
import { type Folder } from '@/domain/folders'
import { type AnnouncedMeeting, meetingMessageText } from '@/domain/meeting'
import { type Mention } from '@/domain/mention'
import {
  type Message,
  type MessageReader,
  type MessageVersion,
  type QuotedMessage,
  type RoomInfo,
  type LinkedMessage,
  type RoomPins
} from '@/domain/message'
import {
  DEFAULT_SETTINGS,
  type IncomingNotice,
  type NotificationLevel,
  type NotificationSettings
} from '@/domain/notifications'
import {
  MAIN_TIMELINE,
  makeReadRoomState,
  NO_FLAGS,
  type RoomFlags,
  type RoomTag,
  type ReceiptTarget,
  type RoomReadState
} from '@/domain/readState'
import { type Result } from '@/domain/result'
import { type Room } from '@/domain/room'
import { type RoomEvent } from '@/domain/roomLine'
import { type RoomMeeting, type RoomMeetings } from '@/domain/roomMeetings'
import {
  type SavedMessage,
  type SavedRef,
  withSaved
} from '@/domain/savedMessages'
import { type ScribePrompt } from '@/domain/scribe'
import {
  computeThreadTitle,
  type ThreadResolution,
  type ThreadSummary
} from '@/domain/thread'
import {
  resolveThreadFollow,
  type ThreadFollow,
  type ThreadPref
} from '@/domain/threadFollow'

interface SavedReadReceipts {
  roomId: string
  targets: readonly ReceiptTarget[]
}

interface FakeNotificationSchedule {
  enabled: boolean
  timezone: string
  days: number[]
  start: string
  end: string
}

export class InMemoryChatRepository
  implements
    ChatRepository,
    Timelines,
    MessageSender,
    NotificationRules,
    AccountPrefs,
    RoomList
{
  readonly savedReadReceipts: SavedReadReceipts[] = []
  readonly #rooms: readonly Room[]
  readonly #readStates = new Map<string, RoomReadState>()
  readonly #threads: Readonly<Record<string, readonly ThreadSummary[]>>
  readonly #messages: Record<string, readonly Message[]>
  readonly #olderPages: Record<string, (readonly Message[])[]>
  readonly #infos: Map<string, RoomInfo>
  readonly sentAttachments: {
    roomId: string
    file: AttachmentUpload
    threadId: string | null
    replyToId: string | null
  }[] = []
  readonly attachmentContents = new Map<string, Uint8Array>()
  readonly thumbnailContents = new Map<string, Uint8Array>()
  readonly sentMessages: {
    roomId: string
    text: string
    replyToId: string | null
    mentions: readonly Mention[]
    command: BotCommand | null
    isEmote: boolean
    isSilent?: boolean
  }[] = []
  readonly #listeners = new Set<(changes: readonly Change[]) => void>()
  #sendError: SendMessageError | null = null
  #saveError: SaveReadReceiptsError | null = null

  constructor(seed: {
    rooms?: readonly Room[]
    readStates?: readonly RoomReadState[]
    threads?: Readonly<Record<string, readonly ThreadSummary[]>>
    messages?: Readonly<Record<string, readonly Message[]>>
    olderPages?: Readonly<Record<string, readonly (readonly Message[])[]>>
    infos?: readonly RoomInfo[]
  }) {
    this.#messages = { ...seed.messages }
    this.#olderPages = Object.fromEntries(
      Object.entries(seed.olderPages ?? {}).map(([id, pages]) => [
        id,
        [...pages]
      ])
    )
    this.#infos = new Map(seed.infos?.map(info => [info.roomId, info]))
    this.#threads = seed.threads ?? {}
    this.#rooms = seed.rooms ?? []
    for (const readState of seed.readStates ?? []) {
      this.#readStates.set(readState.roomId, readState)
    }
  }

  failSavingWith(error: SaveReadReceiptsError): void {
    this.#saveError = error
  }

  subscribe(listener: (changes: readonly Change[]) => void): () => void {
    this.#listeners.add(listener)
    return () => {
      this.#listeners.delete(listener)
    }
  }

  notifyChange(changes: readonly Change[] = [{ kind: 'all' }]): void {
    this.#listeners.forEach(listener => {
      listener(changes)
    })
  }

  failSendingWith(
    error: SendMessageError | null,
    unsentId: string | null = null
  ): void {
    this.#sendError = error
    this.#unsentId = unsentId
  }

  readonly #windows = new Map<
    string,
    Map<string, { from: number; to: number }>
  >()

  #windowOf(
    roomId: string,
    anchorEventId: string | undefined
  ): { from: number; to: number } | null {
    if (!anchorEventId) return null
    const windows =
      this.#windows.get(roomId) ??
      new Map<string, { from: number; to: number }>()
    this.#windows.set(roomId, windows)
    const known = windows.get(anchorEventId)
    if (known) return known
    const page = (this.#olderPages[roomId] ?? []).findIndex(messages =>
      messages.some(message => message.id === anchorEventId)
    )
    if (page < 0) return null
    const window = { from: page, to: page }
    windows.set(anchorEventId, window)
    return window
  }

  fetchRoomMessages(
    roomId: string,
    anchorEventId?: string
  ): Promise<readonly Message[]> {
    const window = this.#windowOf(roomId, anchorEventId)
    const shown = window
      ? (this.#olderPages[roomId] ?? [])
          .slice(window.from, window.to + 1)
          .flat()
      : (this.#messages[roomId] ?? [])
    return Promise.resolve(
      shown.filter(message => !this.ignoredUsers.includes(message.senderId))
    )
  }

  ignoredUsers: readonly string[] = []

  fetchIgnoredUsers(): Promise<readonly string[]> {
    return Promise.resolve(this.ignoredUsers)
  }

  saveIgnoredUser(
    userId: string,
    isIgnored: boolean
  ): Promise<Result<'request_failed'>> {
    if (this.#sendError) {
      return Promise.resolve({ ok: false, error: 'request_failed' })
    }
    const others = this.ignoredUsers.filter(id => id !== userId)
    this.ignoredUsers = isIgnored ? [...others, userId] : others
    this.notifyChange()
    return Promise.resolve({ ok: true })
  }

  readonly reports: { roomId: string; messageId: string; reason: string }[] = []

  saveReport(
    roomId: string,
    messageId: string,
    reason: string
  ): Promise<Result<RoomRequestError>> {
    if (this.#sendError) {
      return Promise.resolve({ ok: false, error: 'request_failed' })
    }
    this.reports.push({ roomId, messageId, reason })
    return Promise.resolve({ ok: true })
  }

  readonly forwards: {
    fromRoomId: string
    messageId: string
    toRoomId: string
  }[] = []

  saveForward(
    fromRoomId: string,
    messageId: string,
    toRoomId: string
  ): Promise<Result<SendMessageError>> {
    return this.#send(() => {
      this.forwards.push({ fromRoomId, messageId, toRoomId })
      this.#showForwarded(fromRoomId, messageId, toRoomId)
    })
  }

  readonly pinnedIds = new Map<string, string[]>()
  canChangePins = true

  fetchPins(roomId: string): Promise<RoomPins> {
    const messages = this.#messages[roomId] ?? []
    return Promise.resolve({
      messages: (this.pinnedIds.get(roomId) ?? [])
        .toReversed()
        .map(id => messages.find(message => message.id === id))
        .filter(message => message !== undefined),
      canChange: this.canChangePins
    })
  }

  fetchLinkedMessage(
    roomId: string,
    eventId: string
  ): Promise<LinkedMessage | null> {
    const message = this.#messages[roomId]?.find(m => m.id === eventId)
    if (!message || message.undecryptable) return Promise.resolve(null)
    const isDeleted = message.notice === 'deleted'
    return Promise.resolve({
      roomId,
      eventId,
      roomName: this.#rooms.find(r => r.id === roomId)?.name ?? '',
      senderId: message.senderId,
      senderName: message.senderName,
      senderAvatarUrl: message.senderAvatarUrl,
      sentAt: message.sentAt,
      text: isDeleted ? '' : message.text,
      isDeleted,
      attachment: isDeleted ? null : message.attachment
    })
  }

  deletedChats: DeletedChats = {}

  folderList: readonly Folder[] = []

  botScopes: BotScopes = {}

  fetchBotScopes(): Promise<BotScopes> {
    return Promise.resolve(this.botScopes)
  }

  saveBotScopes(scopes: BotScopes): Promise<Result<RoomRequestError>> {
    this.botScopes = scopes
    this.notifyChange()
    return Promise.resolve({ ok: true })
  }

  fetchFolders(): Promise<readonly Folder[]> {
    return Promise.resolve(this.folderList)
  }

  saveFolders(folders: readonly Folder[]): Promise<Result<RoomRequestError>> {
    this.folderList = folders
    this.notifyChange()
    return Promise.resolve({ ok: true })
  }

  fetchDeletedChats(): Promise<DeletedChats> {
    return Promise.resolve(this.deletedChats)
  }

  saveDeletedChat(
    roomId: string,
    beforeTs: number
  ): Promise<Result<RoomRequestError>> {
    this.deletedChats = {
      ...this.deletedChats,
      [roomId]: { before_ts: beforeTs }
    }
    this.notifyChange()
    return Promise.resolve({ ok: true })
  }

  removeDeletedChat(roomId: string): Promise<Result<RoomRequestError>> {
    this.deletedChats = Object.fromEntries(
      Object.entries(this.deletedChats).filter(([id]) => id !== roomId)
    )
    this.notifyChange()
    return Promise.resolve({ ok: true })
  }

  savedRefs: SavedRef[] = []

  fetchSavedMessages(): Promise<readonly SavedMessage[]> {
    return Promise.resolve(
      this.savedRefs.map(ref => ({
        ...ref,
        roomName: this.#rooms.find(room => room.id === ref.roomId)?.name ?? '',
        message:
          (this.#messages[ref.roomId] ?? []).find(
            message => message.id === ref.eventId
          ) ?? null
      }))
    )
  }

  saveSavedMessage(
    roomId: string,
    messageId: string,
    isSaved: boolean
  ): Promise<Result<RoomRequestError>> {
    this.savedRefs = withSaved(this.savedRefs, roomId, messageId, isSaved, 0)
    this.notifyChange()
    return Promise.resolve({ ok: true })
  }

  savePinned(
    roomId: string,
    messageIds: readonly string[],
    isPinned: boolean
  ): Promise<Result<RoomRequestError>> {
    if (this.#sendError || !this.canChangePins) {
      return Promise.resolve({ ok: false, error: 'request_failed' })
    }
    const others = (this.pinnedIds.get(roomId) ?? []).filter(
      id => !messageIds.includes(id)
    )
    this.pinnedIds.set(roomId, isPinned ? [...others, ...messageIds] : others)
    this.notifyChange()
    return Promise.resolve({ ok: true })
  }

  readonly roomMeetings = new Map<string, RoomMeeting[]>()
  canChangeMeetings = true
  #meetingCount = 0

  fetchRoomMeetings(roomId: string): Promise<RoomMeetings> {
    return Promise.resolve({
      meetings: [...(this.roomMeetings.get(roomId) ?? [])],
      canChange: this.canChangeMeetings
    })
  }

  async saveNewRoomMeeting(
    roomId: string,
    text: string,
    meeting: AnnouncedMeeting
  ): Promise<Result<SendMessageError>> {
    if (!this.canChangeMeetings) return { ok: false, error: 'request_failed' }
    const sent = await this.saveMessage(roomId, text, { meeting })
    if (!sent.ok) return { ok: false, error: sent.error }
    return this.#associate(roomId, meeting)
  }

  saveRoomMeeting(
    roomId: string,
    messageId: string
  ): Promise<Result<RoomRequestError>> {
    const meeting = (this.#messages[roomId] ?? []).find(
      message => message.id === messageId
    )?.calendarEvent
    if (this.#sendError || !this.canChangeMeetings || !meeting) {
      return Promise.resolve({ ok: false, error: 'request_failed' })
    }
    return this.#associate(roomId, meeting)
  }

  #associate(roomId: string, meeting: AnnouncedMeeting): Promise<{ ok: true }> {
    this.#meetingCount += 1
    this.roomMeetings.set(roomId, [
      ...(this.roomMeetings.get(roomId) ?? []),
      { id: `meeting${String(this.#meetingCount)}`, meeting }
    ])
    this.notifyChange()
    return Promise.resolve({ ok: true })
  }

  async saveMeetingShared(
    roomId: string,
    id: string
  ): Promise<Result<SendMessageError>> {
    const meeting = this.roomMeetings
      .get(roomId)
      ?.find(entry => entry.id === id)?.meeting
    if (!meeting) return { ok: false, error: 'request_failed' }
    const sent = await this.saveMessage(
      roomId,
      meetingMessageText(meeting, 'en', 'UTC'),
      { meeting }
    )
    return sent.ok ? { ok: true } : { ok: false, error: sent.error }
  }

  saveMeetingRemoved(
    roomId: string,
    id: string
  ): Promise<Result<RoomRequestError>> {
    if (this.#sendError || !this.canChangeMeetings) {
      return Promise.resolve({ ok: false, error: 'request_failed' })
    }
    this.roomMeetings.set(
      roomId,
      (this.roomMeetings.get(roomId) ?? []).filter(entry => entry.id !== id)
    )
    this.notifyChange()
    return Promise.resolve({ ok: true })
  }

  mayChangePowerLevels = true

  saveMeetingLevel(): Promise<void> {
    if (this.mayChangePowerLevels) this.canChangeMeetings = true
    return Promise.resolve()
  }

  readonly versions = new Map<string, readonly MessageVersion[]>()

  fetchMessageVersions(
    _roomId: string,
    messageId: string
  ): Promise<readonly MessageVersion[]> {
    return Promise.resolve(this.versions.get(messageId) ?? [])
  }

  readonly readers = new Map<string, readonly MessageReader[]>()

  fetchMessageReaders(
    _roomId: string,
    messageId: string
  ): Promise<readonly MessageReader[]> {
    return Promise.resolve(this.readers.get(messageId) ?? [])
  }

  roomEvents: Record<string, readonly RoomEvent[]> = {}

  fetchRoomEvents(roomId: string): Promise<readonly RoomEvent[]> {
    return Promise.resolve(this.roomEvents[roomId] ?? [])
  }

  fetchHasOlderMessages(
    roomId: string,
    anchorEventId?: string
  ): Promise<boolean> {
    const window = this.#windowOf(roomId, anchorEventId)
    return Promise.resolve(
      window ? window.from > 0 : (this.#olderPages[roomId]?.length ?? 0) > 0
    )
  }

  fetchHasNewerMessages(
    roomId: string,
    anchorEventId?: string
  ): Promise<boolean> {
    return Promise.resolve(this.#windowOf(roomId, anchorEventId) !== null)
  }

  saveNewerMessages(
    roomId: string,
    anchorEventId: string
  ): Promise<Result<FetchOlderMessagesError>> {
    const window = this.#windowOf(roomId, anchorEventId)
    const pages = this.#olderPages[roomId] ?? []
    if (!window) return Promise.resolve({ ok: true })
    if (window.to + 1 < pages.length) window.to += 1
    else this.#joinLatest(roomId, window.from)
    this.notifyChange()
    return Promise.resolve({ ok: true })
  }

  fetchFirstMessageId(roomId: string): Promise<string | null> {
    const oldest = [
      ...(this.#olderPages[roomId] ?? []),
      this.#messages[roomId] ?? []
    ]
      .flat()
      .at(0)
    return Promise.resolve(oldest?.id ?? null)
  }

  saveOlderMessages(
    roomId: string,
    anchorEventId?: string
  ): Promise<Result<FetchOlderMessagesError>> {
    const window = this.#windowOf(roomId, anchorEventId)
    if (window) {
      if (window.from > 0) {
        window.from -= 1
        this.notifyChange()
      }
      return Promise.resolve({ ok: true })
    }
    const page = this.#olderPages[roomId]?.pop()
    if (page) {
      this.#messages[roomId] = [...page, ...(this.#messages[roomId] ?? [])]
      const remaining = this.#olderPages[roomId]?.length ?? 0
      const met = [...(this.#windows.get(roomId)?.values() ?? [])].find(
        window => window.to >= remaining
      )
      if (met) this.#joinLatest(roomId, met.from)
      this.notifyChange()
    }
    return Promise.resolve({ ok: true })
  }

  #joinLatest(roomId: string, from: number): void {
    const pages = this.#olderPages[roomId] ?? []
    this.#messages[roomId] = [
      ...pages.slice(from).flat(),
      ...(this.#messages[roomId] ?? [])
    ]
    this.#olderPages[roomId] = pages.slice(0, from)
    const windows = this.#windows.get(roomId)
    for (const [id, window] of windows ?? []) {
      if (window.to >= from) windows?.delete(id)
    }
  }

  maxUploadSize: number | null = null

  fetchMaxUploadSize(): Promise<number | null> {
    return Promise.resolve(this.maxUploadSize)
  }

  saveAttachment(
    roomId: string,
    file: AttachmentUpload,
    threadId: string | null,
    replyToId: string | null,
    onProgress?: (progress: UploadProgress) => void
  ): Promise<Result<SendAttachmentError>> {
    this.sentAttachments.push({ roomId, file, threadId, replyToId })
    onProgress?.({ loaded: file.data.length, total: file.data.length })
    this.notifyChange()
    return Promise.resolve({ ok: true })
  }

  readonly #uploaded = new Map<string, AttachmentUpload>()

  uploadAttachment(
    _roomId: string,
    file: AttachmentUpload,
    onProgress?: (progress: UploadProgress) => void
  ): Promise<UploadAttachmentResult> {
    const id = `upload${String(this.#uploaded.size + 1)}`
    this.#uploaded.set(id, file)
    onProgress?.({ loaded: file.data.length, total: file.data.length })
    const { name, mimeType } = file
    return Promise.resolve({
      ok: true,
      uploaded: {
        name,
        mimeType,
        isEncrypted: false,
        content: { id }
      }
    })
  }

  sendUploaded(
    roomId: string,
    uploaded: readonly UploadedAttachment[],
    threadId: string | null,
    replyToId: string | null
  ): Promise<Result<SendUploadedError>> {
    return this.#send(() => {
      uploaded.forEach((sent, index) => {
        const up = this.#uploaded.get(String(sent.content.id))
        if (!up) return
        const isLast = index === uploaded.length - 1
        const file = {
          ...up,
          caption: isLast ? sent.caption : undefined,
          captionMentions: isLast ? sent.captionMentions : undefined
        }
        const answers = index === 0 ? replyToId : null
        this.sentAttachments.push({
          roomId,
          file,
          threadId,
          replyToId: answers
        })
        this.#showSent(roomId, file.caption ?? '', answers, {
          attachment: {
            kind: computeAttachmentKind(file.mimeType),
            name: file.name,
            mimeType: file.mimeType,
            size: file.data.length,
            isEncrypted: false,
            dimensions: file.dimensions ?? null,
            duration: file.duration ?? null,
            ...(file.batch !== undefined && { batch: file.batch })
          }
        })
      })
    })
  }

  cancelAttachment(): Promise<void> {
    return Promise.resolve()
  }

  fetchAttachmentContent(
    _roomId: string,
    messageId: string,
    thumbnail = false
  ): Promise<AttachmentContentResult> {
    const data = (
      thumbnail ? this.thumbnailContents : this.attachmentContents
    ).get(messageId)
    return Promise.resolve(
      data ? { ok: true, data } : { ok: false, error: 'not_found' }
    )
  }

  readonly streamUrls = new Map<string, string>()
  readonly thumbnailStreamUrls = new Map<string, string>()

  fetchAttachmentStreamUrl(
    _roomId: string,
    messageId: string,
    thumbnail = false
  ): Promise<string | null> {
    return Promise.resolve(
      (thumbnail ? this.thumbnailStreamUrls : this.streamUrls).get(messageId) ??
        null
    )
  }

  fetchMediaAuth(): Promise<MediaAuth | null> {
    return Promise.resolve(null)
  }

  saveSuppressRoomMention(
    roomId: string,
    isOn: boolean
  ): Promise<Result<RoomRequestError>> {
    this.flags.set(roomId, {
      ...(this.flags.get(roomId) ?? NO_FLAGS),
      suppressRoomMention: isOn
    })
    this.notifyChange()
    return Promise.resolve({ ok: true })
  }

  saveNotificationLevel(
    roomId: string,
    level: NotificationLevel
  ): Promise<Result<RoomRequestError>> {
    const info = this.#infos.get(roomId)
    if (!info) return Promise.resolve({ ok: false, error: 'room_not_found' })
    this.#infos.set(roomId, { ...info, notificationLevel: level })
    this.flags.set(roomId, {
      ...(this.flags.get(roomId) ?? NO_FLAGS),
      notificationLevel: level
    })
    this.notifyChange()
    return Promise.resolve({ ok: true })
  }

  readonly #incomingListeners = new Set<(notice: IncomingNotice) => void>()

  subscribeToIncoming(listener: (notice: IncomingNotice) => void): () => void {
    this.#incomingListeners.add(listener)
    return () => {
      this.#incomingListeners.delete(listener)
    }
  }

  emitIncoming(notice: IncomingNotice): void {
    this.#incomingListeners.forEach(listener => {
      listener(notice)
    })
  }

  notificationSettings: NotificationSettings = DEFAULT_SETTINGS

  fetchNotificationSettings(): Promise<NotificationSettings> {
    return Promise.resolve(this.notificationSettings)
  }

  saveNotificationSettings(
    settings: NotificationSettings
  ): Promise<Result<RoomRequestError>> {
    this.notificationSettings = settings
    this.notifyChange()
    return Promise.resolve({ ok: true })
  }

  hasCallRingRule = false

  saveCallRingRule(): Promise<void> {
    this.hasCallRingRule = true
    return Promise.resolve()
  }

  hasAssistantRequestRule = false

  saveAssistantRequestRule(): Promise<void> {
    this.hasAssistantRequestRule = true
    return Promise.resolve()
  }

  #doNotDisturb = false
  readonly #doNotDisturbListeners = new Set<(isOn: boolean) => void>()
  failsDoNotDisturb = false

  fetchDoNotDisturb(): Promise<boolean> {
    return Promise.resolve(this.#doNotDisturb)
  }

  saveDoNotDisturb(isOn: boolean): Promise<Result<RoomRequestError>> {
    if (this.failsDoNotDisturb) {
      return Promise.resolve({ ok: false, error: 'request_failed' })
    }
    this.changeDoNotDisturbElsewhere(isOn)
    return Promise.resolve({ ok: true })
  }

  subscribeDoNotDisturb(listener: (isOn: boolean) => void): () => void {
    this.#doNotDisturbListeners.add(listener)
    return () => {
      this.#doNotDisturbListeners.delete(listener)
    }
  }

  changeDoNotDisturbElsewhere(isOn: boolean): void {
    if (this.#doNotDisturb === isOn) return
    this.#doNotDisturb = isOn
    this.#doNotDisturbListeners.forEach(listener => {
      listener(isOn)
    })
  }

  privateReceipts = false

  fetchPrivateReceipts(): Promise<boolean> {
    return Promise.resolve(this.privateReceipts)
  }

  savePrivateReceipts(isPrivate: boolean): Promise<Result<RoomRequestError>> {
    this.privateReceipts = isPrivate
    this.notifyChange()
    return Promise.resolve({ ok: true })
  }

  activityMissedCalls: ActivityMissedCall[] = []

  dismissedQuestions: DismissedQuestions = {}

  fetchDismissedQuestions(): Promise<DismissedQuestions> {
    return Promise.resolve(this.dismissedQuestions)
  }

  saveDismissedQuestion(
    id: string,
    closesAt: number
  ): Promise<Result<RoomRequestError>> {
    this.dismissedQuestions = withDismissedQuestion(
      this.dismissedQuestions,
      id,
      closesAt,
      Date.now()
    )
    this.notifyChange()
    return Promise.resolve({ ok: true })
  }

  questionPopups: boolean | null = null

  fetchQuestionPopups(): Promise<boolean | null> {
    return Promise.resolve(this.questionPopups)
  }

  saveQuestionPopups(isEnabled: boolean): Promise<Result<RoomRequestError>> {
    this.questionPopups = isEnabled
    this.notifyChange()
    return Promise.resolve({ ok: true })
  }

  autoplay: boolean | null = null

  fetchAutoplay(): Promise<boolean | null> {
    return Promise.resolve(this.autoplay)
  }

  saveAutoplay(isAutoplay: boolean): Promise<Result<RoomRequestError>> {
    this.autoplay = isAutoplay
    this.notifyChange()
    return Promise.resolve({ ok: true })
  }

  autoTranslate: ScribePrompt | null = null

  fetchAutoTranslate(): Promise<ScribePrompt | null> {
    return Promise.resolve(this.autoTranslate)
  }

  saveAutoTranslate(
    prompt: ScribePrompt | null
  ): Promise<Result<RoomRequestError>> {
    this.autoTranslate = prompt
    this.notifyChange()
    return Promise.resolve({ ok: true })
  }

  composerStyle: ComposerStyle = 'new'

  fetchComposerStyle(): Promise<ComposerStyle> {
    return Promise.resolve(readComposerStyle({ style: this.composerStyle }))
  }

  saveComposerStyle(style: ComposerStyle): Promise<Result<RoomRequestError>> {
    this.composerStyle = style
    this.notifyChange()
    return Promise.resolve({ ok: true })
  }

  notificationSchedule: FakeNotificationSchedule | null = null
  failsNotificationSchedule = false

  fetchNotificationSchedule(): Promise<FakeNotificationSchedule | null> {
    return Promise.resolve(this.notificationSchedule)
  }

  saveNotificationSchedule(
    schedule: FakeNotificationSchedule
  ): Promise<Result<RoomRequestError>> {
    if (this.failsNotificationSchedule) {
      return Promise.resolve({ ok: false, error: 'request_failed' })
    }
    this.notificationSchedule = schedule
    this.notifyChange()
    return Promise.resolve({ ok: true })
  }

  personalizedSeen: string[] = []
  personalizedFails = false

  fetchPersonalizedSteps(): Promise<string[]> {
    return this.personalizedFails
      ? Promise.reject(new Error('M_FORBIDDEN'))
      : Promise.resolve([...this.personalizedSeen])
  }

  savePersonalizedSteps(seen: string[]): Promise<Result<RoomRequestError>> {
    if (this.personalizedFails)
      return Promise.resolve({ ok: false, error: 'request_failed' })
    this.personalizedSeen = [...seen]
    this.notifyChange()
    return Promise.resolve({ ok: true })
  }

  fetchRoomInfo(roomId: string): Promise<RoomInfo | null> {
    const info = this.#infos.get(roomId)
    return Promise.resolve(
      info && (this.pinnedIds.get(roomId)?.length ?? 0) > 0
        ? { ...info, hasPins: true }
        : (info ?? null)
    )
  }

  #unsentId: string | null = null

  async saveMessage(
    roomId: string,
    text: string,
    {
      replyToId = null,
      mentions = [],
      command = null,
      isEmote = false,
      isSilent = false,
      meeting
    }: OutgoingMessageOptions = {}
  ): Promise<SendMessageResult> {
    if (this.#sendError && this.#unsentId) {
      return {
        ok: false,
        error: this.#sendError,
        unsentId: this.#unsentId
      }
    }
    let eventId = ''
    const result = await this.#send(() => {
      this.sentMessages.push({
        roomId,
        text,
        replyToId,
        mentions,
        command,
        isEmote,
        ...(isSilent ? { isSilent } : {})
      })
      eventId = this.#showSent(
        roomId,
        text,
        replyToId,
        meeting ? { calendarEvent: meeting } : {}
      )
    })
    return result.ok ? { ok: true, eventId } : result
  }

  readonly botCommands = new Map<string, readonly BotCommand[]>()

  fetchBotCommands(roomId: string): Promise<readonly BotCommand[]> {
    return Promise.resolve(this.botCommands.get(roomId) ?? [])
  }

  readonly resent: string[] = []
  readonly discarded: string[] = []

  saveResend(
    _roomId: string,
    messageId: string
  ): Promise<Result<SendMessageError>> {
    return this.#send(() => {
      this.resent.push(messageId)
    })
  }

  saveDiscard(
    _roomId: string,
    messageId: string
  ): Promise<Result<SendMessageError>> {
    this.discarded.push(messageId)
    this.notifyChange()
    return Promise.resolve({ ok: true })
  }

  readonly typingNotices: { roomId: string; isTyping: boolean }[] = []
  readonly typingPeople = new Map<string, readonly TypingPerson[]>()

  fetchTypingPeople(roomId: string): Promise<readonly TypingPerson[]> {
    return Promise.resolve(this.typingPeople.get(roomId) ?? [])
  }

  saveTyping(roomId: string, isTyping: boolean): Promise<void> {
    this.typingNotices.push({ roomId, isTyping })
    return Promise.resolve()
  }

  readonly edits: { roomId: string; messageId: string; text: string }[] = []
  readonly reactions: { roomId: string; messageId: string; key: string }[] = []
  readonly redactions: { roomId: string; eventId: string; reason?: string }[] =
    []

  saveEdit(
    roomId: string,
    messageId: string,
    text: string,
    _mentions: readonly Mention[] = []
  ): Promise<Result<SendMessageError>> {
    return this.#send(() => {
      this.edits.push({ roomId, messageId, text })
      this.#change(roomId, messageId, message => ({
        ...message,
        text,
        isEdited: true
      }))
    })
  }

  saveReaction(
    roomId: string,
    messageId: string,
    key: string
  ): Promise<Result<SendMessageError>> {
    return this.#send(() => {
      this.reactions.push({ roomId, messageId, key })
      this.#showReaction(roomId, messageId, key)
    })
  }

  #redactError: RoomRequestError | null = null

  failRedactingWith(error: RoomRequestError | null): void {
    this.#redactError = error
  }

  saveRedaction(
    roomId: string,
    eventId: string,
    reason?: string
  ): Promise<Result<RoomRequestError>> {
    if (this.#sendError || this.#redactError) {
      return Promise.resolve({
        ok: false,
        error: this.#redactError ?? 'request_failed'
      })
    }
    this.redactions.push({ roomId, eventId, ...(reason && { reason }) })
    this.#showRedaction(roomId, eventId)
    this.notifyChange()
    return Promise.resolve({ ok: true })
  }

  readonly #selfSender = {
    userId: '@me:test',
    name: 'Me',
    avatarUrl: null
  }
  #echoCount = 0

  #change(
    roomId: string,
    messageId: string,
    update: (message: Message) => Message
  ): void {
    const messages = this.#messages[roomId]
    if (!messages) return
    this.#messages[roomId] = messages.map(message =>
      message.id === messageId ? update(message) : message
    )
  }

  #showForwarded(
    fromRoomId: string,
    messageId: string,
    toRoomId: string
  ): void {
    const original = this.#messages[fromRoomId]?.find(m => m.id === messageId)
    if (!original) return
    this.#showSent(
      toRoomId,
      original.text,
      null,
      original.calendarEvent ? { calendarEvent: original.calendarEvent } : {}
    )
    const copies = this.#messages[toRoomId]
    const copy = copies?.at(-1)
    if (copies && copy) {
      this.#messages[toRoomId] = [
        ...copies.slice(0, -1),
        { ...copy, isForwarded: true }
      ]
    }
  }

  #quoteOf(roomId: string, replyToId: string | null): QuotedMessage | null {
    if (!replyToId) return null
    const quoted = [
      ...(this.#messages[roomId] ?? []),
      ...[...this.#threadMessages.values()].flat()
    ].find(message => message.id === replyToId)
    return {
      messageId: replyToId,
      senderName: quoted?.senderName ?? null,
      ...(quoted && { senderId: quoted.senderId }),
      text: quoted?.text ?? ''
    }
  }

  #showSent(
    roomId: string,
    text: string,
    replyToId: string | null = null,
    extra: Partial<Pick<Message, 'calendarEvent' | 'attachment'>> = {}
  ): string {
    const echo = this.#echo(roomId, text, replyToId, extra)
    const messages = this.#messages[roomId]
    if (messages) this.#messages[roomId] = [...messages, echo]
    return echo.id
  }

  #echo(
    roomId: string,
    text: string,
    replyToId: string | null,
    extra: Partial<Pick<Message, 'calendarEvent' | 'attachment'>> = {}
  ): Message {
    this.#echoCount += 1
    return {
      id: `$sent${String(this.#echoCount)}`,
      senderId: this.#selfSender.userId,
      senderName: this.#selfSender.name,
      senderAvatarUrl: null,
      isFromBot: false,
      text,
      html: null,
      undecryptable: null,
      notice: null,
      attachment: null,
      sentAt: this.#echoCount + (this.#messages[roomId]?.length ?? 0),
      isOwn: true,
      isReadByOthers: false,
      thread: null,
      replyTo: this.#quoteOf(roomId, replyToId),
      isEdited: false,
      reactions: [],
      sendStatus: 'sent',
      ...extra
    }
  }

  #showReaction(roomId: string, messageId: string, key: string): void {
    this.#echoCount += 1
    const ownReactionId = `$reaction${String(this.#echoCount)}`
    this.#change(roomId, messageId, message => {
      const known = message.reactions.some(reaction => reaction.key === key)
      const own = { key, count: 1, ownReactionId, senders: [this.#selfSender] }
      return {
        ...message,
        reactions: known
          ? message.reactions.map(reaction =>
              reaction.key === key
                ? {
                    ...reaction,
                    count: reaction.count + 1,
                    ownReactionId,
                    senders: [...reaction.senders, this.#selfSender]
                  }
                : reaction
            )
          : [...message.reactions, own]
      }
    })
  }

  #showRedaction(roomId: string, eventId: string): void {
    const messages = this.#messages[roomId]
    if (!messages) return
    this.#messages[roomId] = messages.map(message => {
      if (message.id === eventId) {
        return { ...message, text: '', html: null, notice: 'deleted' as const }
      }
      return {
        ...message,
        reactions: message.reactions
          .map(reaction =>
            reaction.ownReactionId === eventId
              ? {
                  ...reaction,
                  count: reaction.count - 1,
                  ownReactionId: null,
                  senders: reaction.senders.filter(
                    sender => sender.userId !== this.#selfSender.userId
                  )
                }
              : reaction
          )
          .filter(reaction => reaction.count > 0)
      }
    })
  }

  #send(record: () => void): Promise<Result<SendMessageError>> {
    if (this.#sendError) {
      return Promise.resolve({ ok: false, error: this.#sendError })
    }
    record()
    this.notifyChange()
    return Promise.resolve({ ok: true })
  }

  readonly openedRooms: string[] = []

  readonly threadReplies: {
    roomId: string
    threadId: string
    text: string
    mentions: readonly Mention[]
    command: BotCommand | null
    isEmote: boolean
    replyToId: string | null
  }[] = []
  readonly #threadMessages = new Map<string, Message[]>()
  readonly media = new Map<string, MediaContent>()

  seedThread(threadId: string, messages: Message[]): void {
    this.#threadMessages.set(threadId, messages)
  }

  #showInThread(roomId: string, threadId: string, sent: Message): void {
    const messages = this.#messages[roomId]
    const root = messages?.find(message => message.id === threadId)
    if (!messages || !root) return
    const thread = [...(this.#threadMessages.get(threadId) ?? [root]), sent]
    this.#threadMessages.set(threadId, thread)
    this.#change(roomId, threadId, message => ({
      ...message,
      thread: {
        threadId,
        title: computeThreadTitle(message.text),
        replyCount: thread.length - 1,
        lastReply: {
          senderId: sent.senderId,
          senderName: sent.senderName,
          text: sent.text,
          sentAt: sent.sentAt
        },
        repliers: [
          ...new Map(
            thread
              .slice(1)
              .reverse()
              .map(reply => [
                reply.senderId,
                {
                  userId: reply.senderId,
                  name: reply.senderName,
                  avatarUrl: reply.senderAvatarUrl
                }
              ])
          ).values()
        ],
        unread: message.thread?.unread ?? { unreadCount: 0, mentionCount: 0 },
        isParticipating: true
      }
    }))
  }

  readonly cannotRootThread = new Set<string>()

  #quotedThreadOf(message: Message): string | null {
    const quotedId = message.replyTo?.messageId
    if (!quotedId || this.cannotRootThread.has(quotedId)) return null
    return this.#threadRootOf(quotedId) ?? quotedId
  }

  #threadRootOf(messageId: string): string | null {
    for (const [threadId, thread] of this.#threadMessages) {
      if (thread.slice(1).some(message => message.id === messageId)) {
        return threadId
      }
    }
    return null
  }

  saveCopyToThread(
    roomId: string,
    messageId: string,
    chosenThreadId?: string
  ): Promise<
    | { ok: true; threadId: string }
    | { ok: false; error: SendMessageError | 'cannot_thread' }
  > {
    if (this.#sendError) {
      return Promise.resolve({ ok: false, error: this.#sendError })
    }
    const message = this.#messages[roomId]?.find(
      candidate => candidate.id === messageId
    )
    if (!message) return Promise.resolve({ ok: false, error: 'room_not_found' })
    const threadId = chosenThreadId ?? this.#quotedThreadOf(message)
    if (!threadId) return Promise.resolve({ ok: false, error: 'cannot_thread' })
    this.#showInThread(roomId, threadId, {
      ...this.#echo(roomId, message.text, null),
      html: message.html,
      attachment: message.attachment
    })
    this.notifyChange()
    return Promise.resolve({ ok: true, threadId })
  }

  fetchThreadMessages(
    _roomId: string,
    threadId: string
  ): Promise<readonly Message[] | null> {
    return Promise.resolve(this.#threadMessages.get(threadId) ?? null)
  }

  saveThreadReply(
    roomId: string,
    threadId: string,
    text: string,
    {
      mentions = [],
      command = null,
      isEmote = false,
      replyToId = null
    }: OutgoingMessageOptions = {}
  ): Promise<Result<SendMessageError>> {
    if (this.#sendError) {
      return Promise.resolve({ ok: false, error: this.#sendError })
    }
    this.threadReplies.push({
      roomId,
      threadId,
      text,
      mentions,
      command,
      isEmote,
      replyToId
    })
    this.#showInThread(roomId, threadId, this.#echo(roomId, text, replyToId))
    this.notifyChange()
    return Promise.resolve({ ok: true })
  }

  fetchMedia(mxcUrl: string): Promise<MediaContent | null> {
    return Promise.resolve(this.media.get(mxcUrl) ?? null)
  }

  readonly linkPreviews = new Map<string, LinkPreview>()

  fetchLinkPreview(_roomId: string, url: string): Promise<LinkPreview | null> {
    return Promise.resolve(this.linkPreviews.get(url) ?? null)
  }

  syncState: SyncState = 'ready'

  fetchSyncState(): Promise<SyncState> {
    return Promise.resolve(this.syncState)
  }

  saveOpenRoom(roomId: string): Promise<void> {
    this.openedRooms.push(roomId)
    return Promise.resolve()
  }

  roomSearches: string[] = []

  saveRoomSearch(query: string): Promise<void> {
    this.roomSearches.push(query)
    return Promise.resolve()
  }

  saveMoreRooms(): Promise<boolean> {
    return Promise.resolve(false)
  }

  fetchRoomListProgress(): Promise<RoomListProgress> {
    const total = this.#rooms.length
    const legacy = { isSynced: true }
    return Promise.resolve({
      ...legacy,
      shown: total,
      total,
      isLoadingMore: false
    })
  }

  fetchRoomList(): Promise<readonly RoomListItem[]> {
    return Promise.resolve(
      this.#rooms.map((room): RoomListItem => {
        const last = this.#messages[room.id]?.at(-1)
        const known = last ? {} : { isKnownEmpty: true }
        const fileName =
          last &&
          !last.undecryptable &&
          !last.text &&
          last.attachment?.kind === 'file'
            ? last.attachment.name.trim()
            : ''
        return {
          ...known,
          room,
          lastActivityAt: last?.sentAt ?? 0,
          lastMessage: last
            ? {
                kind: last.undecryptable
                  ? 'encrypted'
                  : (last.attachment?.kind ?? 'text'),
                text: last.undecryptable ? '' : last.text || fileName,
                ...(fileName ? { isFileName: true as const } : {}),
                senderName: last.senderName,
                isOwn: last.isOwn,
                sentAt: last.sentAt,
                tick:
                  last.isOwn && last.sendStatus === 'sent'
                    ? last.isReadByOthers
                      ? 'read'
                      : 'sent'
                    : null
              }
            : null
        }
      })
    )
  }

  fetchSpaceRooms(spaceId: string): Promise<readonly Room[]> {
    return Promise.resolve(
      this.#rooms.filter(room => room.parentSpaceIds.includes(spaceId))
    )
  }

  readonly flags = new Map<string, RoomFlags>()

  fetchRoomFlags(roomId: string): Promise<RoomFlags> {
    return Promise.resolve(this.flags.get(roomId) ?? NO_FLAGS)
  }

  fetchMuteEnds(): Promise<Readonly<Record<string, number>>> {
    return Promise.resolve(
      Object.fromEntries(
        [...this.flags].flatMap(([id, { muteUntil }]) =>
          muteUntil === undefined ? [] : [[id, muteUntil]]
        )
      )
    )
  }

  saveMarkedUnread(
    roomId: string,
    isMarkedUnread: boolean
  ): Promise<Result<RoomRequestError>> {
    this.flags.set(roomId, {
      ...(this.flags.get(roomId) ?? NO_FLAGS),
      isMarkedUnread
    })
    this.notifyChange()
    return Promise.resolve({ ok: true })
  }

  failsRoomNotificationPrefs = false

  failsMobilePush = false

  saveRoomNotificationPrefs(
    roomId: string,
    prefs: {
      followAllThreads: boolean
      badgeEveryMessage: boolean
      desktop: boolean
      mobile: boolean
      suppressRoomMention: boolean
      muteUntil?: number
    }
  ): Promise<Result<RoomRequestError>> {
    const before = this.flags.get(roomId) ?? NO_FLAGS
    const changesMobile = prefs.mobile !== (before.mobile ?? true)
    if (
      this.failsRoomNotificationPrefs ||
      (this.failsMobilePush && changesMobile)
    ) {
      return Promise.resolve({ ok: false, error: 'request_failed' })
    }
    const { muteUntil: _end, ...kept } = before
    this.flags.set(roomId, {
      ...kept,
      followAllThreads: prefs.followAllThreads,
      badgeEveryMessage: prefs.badgeEveryMessage,
      desktop: prefs.desktop,
      mobile: prefs.mobile,
      suppressRoomMention: prefs.suppressRoomMention,
      ...(prefs.muteUntil !== undefined && { muteUntil: prefs.muteUntil })
    })
    this.notifyChange()
    return Promise.resolve({ ok: true })
  }

  changeMobilePushElsewhere(roomId: string, isOn: boolean): void {
    this.flags.set(roomId, {
      ...(this.flags.get(roomId) ?? NO_FLAGS),
      mobile: isOn
    })
    this.notifyChange()
  }

  saveRoomTag(
    roomId: string,
    tag: RoomTag | null
  ): Promise<Result<RoomRequestError>> {
    this.flags.set(roomId, { ...(this.flags.get(roomId) ?? NO_FLAGS), tag })
    this.notifyChange()
    return Promise.resolve({ ok: true })
  }

  saveRoomFolder(
    roomId: string,
    folder: string,
    isIn: boolean
  ): Promise<Result<RoomRequestError>> {
    const flags = this.flags.get(roomId) ?? NO_FLAGS
    const others = (flags.folders ?? []).filter(each => each !== folder)
    this.flags.set(roomId, {
      ...flags,
      folders: isIn ? [...others, folder] : others
    })
    this.notifyChange()
    return Promise.resolve({ ok: true })
  }

  receiveReadState(state: RoomReadState): void {
    this.#readStates.set(state.roomId, state)
    this.notifyChange([{ kind: 'receipt', roomId: state.roomId }])
  }

  fetchRoomReadState(roomId: string): Promise<RoomReadState | null> {
    return Promise.resolve(this.#readStates.get(roomId) ?? null)
  }

  async fetchRoomReadStates(): Promise<
    readonly { roomId: string; state: RoomReadState | null; flags: RoomFlags }[]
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

  readonly resolvedThreads = new Set<string>()

  fetchThreadResolution(
    _roomId: string,
    threadId: string
  ): Promise<ThreadResolution> {
    return Promise.resolve({
      isResolved: this.resolvedThreads.has(threadId),
      canChange: true
    })
  }

  saveThreadResolved(
    _roomId: string,
    threadId: string,
    isResolved: boolean
  ): Promise<Result<RoomRequestError>> {
    if (isResolved) this.resolvedThreads.add(threadId)
    else this.resolvedThreads.delete(threadId)
    this.notifyChange()
    return Promise.resolve({ ok: true })
  }

  readonly threadPrefs = new Map<string, ThreadPref>()

  fetchThreadFollow(_roomId: string, threadId: string): Promise<ThreadFollow> {
    return Promise.resolve(
      resolveThreadFollow(false, this.threadPrefs.get(threadId))
    )
  }

  saveThreadPref(
    _roomId: string,
    threadId: string,
    pref: ThreadPref
  ): Promise<Result<RoomRequestError>> {
    this.threadPrefs.set(threadId, pref)
    this.notifyChange()
    return Promise.resolve({ ok: true })
  }

  fetchRoomThreads(roomId: string): Promise<readonly ThreadSummary[]> {
    return Promise.resolve(this.#threads[roomId] ?? [])
  }

  activityMentions: ActivityMention[] = []
  activityReactions: ActivityReaction[] = []

  fetchActivity(): Promise<{
    mentions: readonly ActivityMention[]
    threads: readonly ActivityThread[]
    reactions: readonly ActivityReaction[]
    missedCalls: readonly ActivityMissedCall[]
  }> {
    return Promise.resolve({
      mentions: this.activityMentions,
      reactions: this.activityReactions,
      missedCalls: this.activityMissedCalls,
      threads: this.#rooms.flatMap(room =>
        (this.#threads[room.id] ?? []).map(thread => ({
          roomId: room.id,
          roomName: room.name,
          thread
        }))
      )
    })
  }

  saveReadReceipts(
    roomId: string,
    targets: readonly ReceiptTarget[]
  ): Promise<Result<SaveReadReceiptsError>> {
    if (this.#saveError) {
      return Promise.resolve({ ok: false, error: this.#saveError })
    }
    this.savedReadReceipts.push({ roomId, targets })
    const readState = this.#readStates.get(roomId)
    if (readState) {
      const read = makeReadRoomState(readState)
      const isRead = (threadId: string): boolean =>
        targets.some(target => target.threadId === threadId)
      this.#readStates.set(roomId, {
        ...readState,
        main: isRead(MAIN_TIMELINE) ? read.main : readState.main,
        threads: readState.threads.map((thread, index) =>
          isRead(thread.threadId) ? (read.threads[index] ?? thread) : thread
        )
      })
    }
    this.notifyChange()
    return Promise.resolve({ ok: true })
  }
}
