import { InMemoryNotifier } from '@/adapters/memory/InMemoryNotifier'
import { InMemorySearchIndex } from '@/adapters/memory/InMemorySearchIndex'
import { type Analytics } from '@/application/ports/Analytics'
import { type BotProvisioning } from '@/application/ports/BotProvisioning'
import { type CallMedia } from '@/application/ports/CallMedia'
import { type Calls } from '@/application/ports/Calls'
import { type ChatRepository } from '@/application/ports/ChatRepository'
import { type ConsentStore } from '@/application/ports/ConsentStore'
import { type Directory } from '@/application/ports/Directory'
import { type DrivePicker } from '@/application/ports/DrivePicker'
import { type Encryption } from '@/application/ports/Encryption'
import { type Gifs } from '@/application/ports/Gifs'
import { type MailComposer } from '@/application/ports/MailComposer'
import { type MeetingActions } from '@/application/ports/MeetingActions'
import { type Notifier } from '@/application/ports/Notifier'
import { type Polls } from '@/application/ports/Polls'
import {
  type Presence,
  type StatusListener
} from '@/application/ports/Presence'
import { type PushPusher } from '@/application/ports/PushPusher'
import { type PushSubscriber } from '@/application/ports/PushSubscriber'
import { type RecoveryVault } from '@/application/ports/RecoveryVault'
import { type RoomListCache } from '@/application/ports/RoomListCache'
import { type RoomManagement } from '@/application/ports/RoomManagement'
import { type Scribe } from '@/application/ports/Scribe'
import { type SearchIndex } from '@/application/ports/SearchIndex'
import { type UserSettings } from '@/application/ports/UserSettings'
import {
  makeAnalyticsConsent,
  makeTrackPage,
  makeTrackUiAction,
  type AnalyticsConsent,
  type ConsentScope,
  type TrackPage,
  type TrackUiAction
} from '@/application/useCases/analyticsConsent'
import {
  makeFetchMyBot,
  makeRecoverMyAssistant,
  makeInviteMyAssistant,
  makeOpenMyAssistant,
  type FetchMyBot,
  type RecoverMyAssistant,
  type InviteMyAssistant,
  type OpenMyAssistant,
  makeFetchMyAssistantRoomId,
  type FetchMyAssistantRoomId,
  makeWatchMyAssistantKeys,
  type WatchMyAssistantKeys
} from '@/application/useCases/assistant'
import {
  makeFetchAttachmentPreview,
  makeFetchSharedContent,
  makeOpenAttachment,
  makeSendAttachment,
  type FetchAttachmentPreview,
  type FetchSharedContent,
  type OpenAttachment,
  type SendAttachment
} from '@/application/useCases/attachments'
import {
  makeFetchBotCommands,
  type FetchBotCommands
} from '@/application/useCases/botCommands'
import {
  makeCallControls,
  type CallControls
} from '@/application/useCases/calls'
import {
  makeCopyMessageLink,
  type CopyMessageLink
} from '@/application/useCases/copyMessageLink'
import {
  makeFetchDeviceSecurity,
  makeRestoreHistory,
  makeSetUpRecovery,
  makeVerifyDevice,
  type FetchDeviceSecurity,
  type RestoreHistory,
  type SetUpRecovery,
  type VerifyDevice
} from '@/application/useCases/deviceSecurity'
import {
  makeFetchDevices,
  makeRemoveDevice,
  makeRenameDevice,
  makeResetIdentity,
  type FetchDevices,
  type RemoveDevice,
  type RenameDevice,
  type ResetIdentity
} from '@/application/useCases/devices'
import {
  makeFetchPerson,
  makeInviteContact,
  makeSearchContacts,
  type FetchPerson,
  type InviteContact,
  type SearchContacts,
  makeFetchAddressBook,
  type FetchAddressBook
} from '@/application/useCases/directory'
import {
  makeDiscardRoomSession,
  type DiscardRoomSession
} from '@/application/useCases/discardRoomSession'
import {
  makeFetchChannelThreads,
  type FetchChannelThreads
} from '@/application/useCases/fetchChannelThreads'
import {
  makeFetchChatView,
  type FetchChatView
} from '@/application/useCases/fetchChatView'
import {
  makeFetchRoomList,
  type FetchRoomList
} from '@/application/useCases/fetchRoomList'
import {
  makeFetchSpaceRoomSummaries,
  type FetchSpaceRoomSummaries
} from '@/application/useCases/fetchSpaceRoomSummaries'
import { makeSendGif, type SendGif } from '@/application/useCases/gifs'
import {
  makeLoadOlderMessages,
  type LoadOlderMessages
} from '@/application/useCases/loadOlderMessages'
import {
  makeMarkRoomAsRead,
  makeMarkRoomAsUnread,
  makeMarkSpaceAsRead,
  type MarkRoomAsRead,
  type MarkRoomAsUnread,
  type MarkSpaceAsRead
} from '@/application/useCases/markRoomAsRead'
import {
  makeFetchLinkPreview,
  makeFetchMedia,
  type FetchLinkPreview,
  type FetchMedia
} from '@/application/useCases/media'
import {
  makeFetchRoomMembers,
  type FetchRoomMembers
} from '@/application/useCases/members'
import {
  makeDeleteMessage,
  makeDiscardMessage,
  makeRetryMessage,
  makeEditMessage,
  makeToggleReaction,
  type DeleteMessage,
  type RetryMessage,
  type EditMessage,
  type ToggleReaction
} from '@/application/useCases/messageActions'
import {
  makeFetchIgnoredUsers,
  makeFetchMessageReaders,
  makeFetchMessageVersions,
  makeFetchPins,
  makeForwardMessage,
  makeIgnorePerson,
  makeReportMessage,
  makeFetchSavedMessages,
  makeSetPinned,
  makeSetSaved,
  type FetchIgnoredUsers,
  type FetchMessageReaders,
  type FetchMessageVersions,
  type FetchPins,
  type ForwardMessage,
  type IgnorePerson,
  type ReportMessage,
  type FetchSavedMessages,
  type SetPinned,
  type SetSaved
} from '@/application/useCases/messageExtras'
import {
  makeFetchSyncState,
  makeLoadMoreRooms,
  makeOpenRoom,
  type FetchSyncState,
  type LoadMoreRooms,
  type OpenRoom
} from '@/application/useCases/navigation'
import {
  makeFetchActivity,
  makeFetchNotificationDevice,
  makeSaveNotificationDevice,
  makeWatchNotifications,
  type FetchActivity,
  type FetchNotificationDevice,
  type SaveNotificationDevice,
  type WatchNotifications
} from '@/application/useCases/notifications'
import {
  makeCreatePoll,
  makeEndPoll,
  makeVotePoll,
  type CreatePoll,
  type EndPoll,
  type VotePoll
} from '@/application/useCases/polls'
import {
  makeApproveIdentity,
  makeFetchIdentityWarnings,
  makeFetchIdentityNeedsApproval,
  makeTrackProfileOpened,
  type ApproveIdentity,
  type FetchIdentityWarnings,
  type FetchIdentityNeedsApproval,
  type TrackProfileOpened
} from '@/application/useCases/profile'
import {
  makeFetchNotificationSettings,
  makeSaveNotificationSettings,
  makeFetchPrivateReceipts,
  makeSavePrivateReceipts,
  makeSetNotificationLevel,
  makeSetRoomTag,
  type SetRoomTag,
  type FetchNotificationSettings,
  type SaveNotificationSettings,
  type FetchPrivateReceipts,
  type SavePrivateReceipts,
  type SetNotificationLevel
} from '@/application/useCases/roomActions'
import {
  makeAnswerInvite,
  makeCreateRoom,
  makeFetchInvites,
  makeFetchMembers,
  makeFetchPermissions,
  makeFetchPublicRooms,
  makeFetchSpaceChildren,
  makeInviteMember,
  makeJoinRoom,
  makeLeaveRoom,
  makeRemoveMember,
  makeSetMemberRole,
  makeSaveRoomAvatar,
  makeSaveRoomSettings,
  makeStartDirectChat,
  type AnswerInvite,
  type CreateRoom,
  type FetchInvites,
  type FetchMembers,
  type FetchPermissions,
  type FetchPublicRooms,
  type FetchSpaceChildren,
  type InviteMember,
  type JoinRoom,
  type LeaveRoom,
  type RemoveMember,
  type SetMemberRole,
  type SaveRoomAvatar,
  type SaveRoomSettings,
  type StartDirectChat
} from '@/application/useCases/roomManagement'
import {
  makeSearchAllMessages,
  makeSearchMessages,
  type SearchAllMessages,
  type SearchMessages
} from '@/application/useCases/search'
import {
  makeSendMessage,
  type SendMessage
} from '@/application/useCases/sendMessage'
import {
  makeFetchStatus,
  makeSetStatus,
  type FetchStatus,
  type SetStatus
} from '@/application/useCases/status'
import {
  makeFetchThreadMessages,
  makeFetchThreadFollow,
  makeFetchThreadResolution,
  makeReplyInThread,
  makeSaveThreadPref,
  makeSaveThreadResolved,
  makeTrackThreadOpened,
  type FetchThreadMessages,
  type FetchThreadFollow,
  type FetchThreadResolution,
  type ReplyInThread,
  type SaveThreadPref,
  type SaveThreadResolved,
  type TrackThreadOpened
} from '@/application/useCases/threads'
import {
  makeFetchTypingNames,
  makeNotifyTyping,
  type FetchTypingNames,
  type NotifyTyping
} from '@/application/useCases/typing'
import {
  makeUnlockDevice,
  type UnlockDevice
} from '@/application/useCases/unlockDevice'
import {
  makeVerification,
  type Verification
} from '@/application/useCases/verification'
import {
  makeSyncWebPush,
  type SyncWebPush
} from '@/application/useCases/webPush'
import { type MeetFeatures, type SharedSettings } from '@/domain/twakeServices'
import { type WebPushConfig } from '@/domain/webPush'

/** What the screens receive from the composition root, through a context. */
export interface ChatApp {
  verification: Verification
  fetchDevices: FetchDevices
  removeDevice: RemoveDevice
  renameDevice: RenameDevice
  /** The public key of this device, to compare it with what another client shows. */
  fetchOwnDeviceKey: () => Promise<string | null>
  resetIdentity: ResetIdentity
  /**
   * The recovery key ToM keeps for the user (D14), to copy it; null without
   * ToM. Never keep what it returns longer than the copy.
   */
  fetchRecoveryKey: (() => Promise<string | null>) | null
  createRoom: CreateRoom
  startDirectChat: StartDirectChat
  fetchInvites: FetchInvites
  answerInvite: AnswerInvite
  joinRoom: JoinRoom
  leaveRoom: LeaveRoom
  inviteMember: InviteMember
  removeMember: RemoveMember
  setMemberRole: SetMemberRole
  trackProfileOpened: TrackProfileOpened
  fetchIdentityNeedsApproval: FetchIdentityNeedsApproval
  approveIdentity: ApproveIdentity
  fetchIdentityWarnings: FetchIdentityWarnings
  fetchMembers: FetchMembers
  fetchPermissions: FetchPermissions
  saveRoomSettings: SaveRoomSettings
  saveRoomAvatar: SaveRoomAvatar
  fetchSpaceChildren: FetchSpaceChildren
  fetchPublicRooms: FetchPublicRooms
  markSpaceAsRead: MarkSpaceAsRead
  fetchRoomList: FetchRoomList
  fetchSyncState: FetchSyncState
  openRoom: OpenRoom
  loadMoreRooms: LoadMoreRooms
  fetchChatView: FetchChatView
  fetchThreadMessages: FetchThreadMessages
  trackThreadOpened: TrackThreadOpened
  replyInThread: ReplyInThread
  fetchThreadResolution: FetchThreadResolution
  saveThreadResolved: SaveThreadResolved
  fetchThreadFollow: FetchThreadFollow
  saveThreadPref: SaveThreadPref
  fetchMedia: FetchMedia
  fetchLinkPreview: FetchLinkPreview
  fetchChannelThreads: FetchChannelThreads
  fetchSpaceRoomSummaries: FetchSpaceRoomSummaries
  sendMessage: SendMessage
  editMessage: EditMessage
  deleteMessage: DeleteMessage
  retryMessage: RetryMessage
  discardMessage: RetryMessage
  toggleReaction: ToggleReaction
  copyMessageLink: CopyMessageLink
  discardRoomSession: DiscardRoomSession
  fetchTypingNames: FetchTypingNames
  fetchRoomMembers: FetchRoomMembers
  fetchBotCommands: FetchBotCommands
  /** The assistant of the user (D27); null without ToM. */
  fetchMyBot: FetchMyBot | null
  /** Asks for the identity of the assistant back (D27); null without ToM. */
  recoverMyAssistant: RecoverMyAssistant | null
  /**
   * The theme and language of the common settings (D38, D67): they win over
   * the choices made on this device. Null without ToM or common settings.
   */
  fetchSharedSettings: (() => Promise<SharedSettings>) | null
  /** Where the user changes the common settings; null without the page. */
  commonSettingsUrl: string | null
  openMyAssistant: OpenMyAssistant | null
  /** Trusts the assistant again on new keys (D27); null without ToM. */
  watchMyAssistantKeys: WatchMyAssistantKeys | null
  /** Null without ToM: no assistant to keep at the top of the list. */
  fetchMyAssistantRoomId: FetchMyAssistantRoomId | null
  inviteMyAssistant: InviteMyAssistant | null
  notifyTyping: NotifyTyping
  markRoomAsRead: MarkRoomAsRead
  markRoomAsUnread: MarkRoomAsUnread
  loadOlderMessages: LoadOlderMessages
  sendAttachment: SendAttachment
  setNotificationLevel: SetNotificationLevel
  setRoomTag: SetRoomTag
  ignorePerson: IgnorePerson
  fetchIgnoredUsers: FetchIgnoredUsers
  reportMessage: ReportMessage
  forwardMessage: ForwardMessage
  fetchPins: FetchPins
  setPinned: SetPinned
  fetchSavedMessages: FetchSavedMessages
  setSaved: SetSaved
  fetchMessageVersions: FetchMessageVersions
  fetchMessageReaders: FetchMessageReaders
  watchNotifications: WatchNotifications
  fetchActivity: FetchActivity
  fetchNotificationDevice: FetchNotificationDevice
  saveNotificationDevice: SaveNotificationDevice
  /** Null without a push gateway: notifications need the tab open. */
  syncWebPush: SyncWebPush | null
  fetchNotificationSettings: FetchNotificationSettings
  saveNotificationSettings: SaveNotificationSettings
  fetchPrivateReceipts: FetchPrivateReceipts
  savePrivateReceipts: SavePrivateReceipts
  /** Null when the homeserver has no ToM server: the screens hide contacts. */
  searchContacts: SearchContacts | null
  /** Null without ToM: no contacts screen to fill. */
  fetchAddressBook: FetchAddressBook | null
  inviteContact: InviteContact | null
  fetchPerson: FetchPerson | null
  searchMessages: SearchMessages
  /** Spotchat: the messages of every room this device has read. */
  searchAllMessages: SearchAllMessages
  openAttachment: OpenAttachment
  fetchAttachmentPreview: FetchAttachmentPreview
  fetchSharedContent: FetchSharedContent
  fetchDeviceSecurity: FetchDeviceSecurity
  verifyDevice: VerifyDevice
  restoreHistory: RestoreHistory
  setUpRecovery: SetUpRecovery
  /** Null without a vault (no ToM server): the user enters their key. */
  unlockDevice: UnlockDevice | null
  analytics: Analytics
  /** Null without an analytics endpoint nor Sentry: nothing to consent to. */
  analyticsConsent: AnalyticsConsent | null
  trackPage: TrackPage
  trackUiAction: TrackUiAction
  /** Null without calls (tests): the screens hide the call button. */
  callControls: CallControls | null
  /** Null without Twake Drive and the Twake SSO (D36): no Drive button. */
  drivePicker: DrivePicker | null
  /** Null without the stack of the workplace and the Twake SSO (D53). */
  scribe: Scribe | null
  /**
   * Null without the stack of the workplace and the Twake SSO (D65): « Send
   * an e-mail » opens Twake Mail in a tab.
   */
  mailComposer: MailComposer | null
  /** The status of a person (D54); null without presence (tests). */
  fetchStatus: FetchStatus | null
  setStatus: SetStatus | null
  /** Live statuses; the unsubscribe function. */
  subscribeStatuses: ((listener: StatusListener) => () => void) | null
  /** Polls (D54); null without them (tests). */
  createPoll: CreatePoll | null
  votePoll: VotePoll | null
  endPoll: EndPoll | null
  /** GIFs through twake-common-proxy (D63); null without it. */
  gifs: Gifs | null
  sendGif: SendGif | null
  /** Calls the listener after any change; returns the unsubscribe function. */
  subscribe: (listener: () => void) => () => void
}

/** The only place where the use cases get their ports. */
export function createChatApp(deps: {
  chatRepository: ChatRepository
  roomManagement: RoomManagement
  encryption: Encryption
  analytics: Analytics
  /** Absent without a ToM server. */
  directory?: Directory
  botProvisioning?: BotProvisioning
  /** Absent without a ToM server. */
  recoveryVault?: RecoveryVault
  /** Absent without ToM or without common settings (D38). */
  userSettings?: UserSettings
  commonSettingsUrl?: string | null
  /** Absent in tests: no head start on reload. */
  roomListCache?: RoomListCache
  /** The messages read on this device, for the search of encrypted rooms. */
  searchIndex?: SearchIndex
  /** Absent in tests: nothing is shown nor played. */
  notifier?: Notifier
  /** Absent without an analytics endpoint nor Sentry: nothing is asked. */
  consentStore?: ConsentStore
  /** What the choice covers; default the analytics alone. */
  consentScope?: ConsentScope
  /** Absent without a push gateway (D22): no notification with the tab closed. */
  webPush?: {
    config: WebPushConfig
    subscriber: PushSubscriber
    pusher: PushPusher
  }
  /** Absent in tests: no calls. */
  calls?: Calls
  callMedia?: CallMedia
  /** Absent without Meet behind the calls (D30). */
  meetingActions?: MeetingActions
  meetFeatures?: MeetFeatures | null
  /** Absent without Twake Drive and the Twake SSO (D36). */
  drivePicker?: DrivePicker
  /** Absent without the stack of the workplace and the Twake SSO (D53). */
  scribe?: Scribe
  /** Absent without the stack of the workplace and the Twake SSO (D65). */
  mailComposer?: MailComposer
  /** Absent in tests: no status, no polls (D54). */
  presence?: Presence
  polls?: Polls
  /** Absent without a ToM server (D63). */
  gifs?: Gifs
}): ChatApp {
  const {
    chatRepository,
    roomManagement,
    encryption,
    analytics,
    directory,
    botProvisioning,
    recoveryVault,
    userSettings,
    commonSettingsUrl = null,
    roomListCache,
    consentStore,
    consentScope,
    webPush,
    calls,
    callMedia,
    meetingActions,
    meetFeatures,
    drivePicker,
    scribe,
    mailComposer,
    presence,
    polls,
    gifs,
    notifier = new InMemoryNotifier()
  } = deps
  const markRoomAsRead = makeMarkRoomAsRead({ chatRepository, analytics })
  const manage = { roomManagement, analytics }
  const sendAttachment = makeSendAttachment({ chatRepository, analytics })
  // Without an index of the device, what this page has read
  const searchIndex = deps.searchIndex ?? new InMemorySearchIndex()
  return {
    drivePicker: drivePicker ?? null,
    scribe: scribe ?? null,
    mailComposer: mailComposer ?? null,
    analyticsConsent: consentStore
      ? makeAnalyticsConsent({ analytics, consentStore, scope: consentScope })
      : null,
    trackPage: makeTrackPage({ analytics }),
    trackUiAction: makeTrackUiAction({ analytics }),
    callControls:
      calls && callMedia
        ? makeCallControls({
            calls,
            callMedia,
            chatRepository,
            analytics,
            meetingActions,
            meetFeatures
          })
        : null,
    createRoom: makeCreateRoom(manage),
    startDirectChat: makeStartDirectChat(manage),
    fetchInvites: makeFetchInvites(manage),
    answerInvite: makeAnswerInvite(manage),
    joinRoom: makeJoinRoom(manage),
    leaveRoom: makeLeaveRoom(manage),
    inviteMember: makeInviteMember(manage),
    removeMember: makeRemoveMember(manage),
    setMemberRole: makeSetMemberRole(manage),
    trackProfileOpened: makeTrackProfileOpened({ analytics }),
    fetchIdentityNeedsApproval: makeFetchIdentityNeedsApproval({ encryption }),
    approveIdentity: makeApproveIdentity({ encryption, analytics }),
    fetchIdentityWarnings: makeFetchIdentityWarnings({
      roomManagement,
      encryption
    }),
    fetchMembers: makeFetchMembers(manage),
    fetchPermissions: makeFetchPermissions(manage),
    saveRoomSettings: makeSaveRoomSettings(manage),
    saveRoomAvatar: makeSaveRoomAvatar(manage),
    fetchSpaceChildren: makeFetchSpaceChildren(manage),
    fetchPublicRooms: makeFetchPublicRooms(manage),
    markSpaceAsRead: makeMarkSpaceAsRead({
      chatRepository,
      analytics,
      markRoomAsRead
    }),
    fetchRoomList: makeFetchRoomList({ chatRepository, roomListCache }),
    fetchSyncState: makeFetchSyncState({ chatRepository }),
    openRoom: makeOpenRoom({ chatRepository, analytics }),
    loadMoreRooms: makeLoadMoreRooms({ chatRepository, analytics }),
    fetchChatView: makeFetchChatView({ chatRepository }),
    fetchThreadMessages: makeFetchThreadMessages({ chatRepository }),
    trackThreadOpened: makeTrackThreadOpened({ analytics }),
    replyInThread: makeReplyInThread({ chatRepository, analytics }),
    fetchThreadResolution: makeFetchThreadResolution({ chatRepository }),
    saveThreadResolved: makeSaveThreadResolved({ chatRepository, analytics }),
    fetchThreadFollow: makeFetchThreadFollow({ chatRepository }),
    saveThreadPref: makeSaveThreadPref({ chatRepository, analytics }),
    fetchMedia: makeFetchMedia({ chatRepository }),
    fetchLinkPreview: makeFetchLinkPreview({ chatRepository }),
    fetchChannelThreads: makeFetchChannelThreads({ chatRepository }),
    fetchSpaceRoomSummaries: makeFetchSpaceRoomSummaries({ chatRepository }),
    sendMessage: makeSendMessage({ chatRepository, analytics }),
    editMessage: makeEditMessage({ chatRepository, analytics }),
    deleteMessage: makeDeleteMessage({ chatRepository, analytics }),
    retryMessage: makeRetryMessage({ chatRepository, analytics }),
    discardMessage: makeDiscardMessage({ chatRepository, analytics }),
    toggleReaction: makeToggleReaction({ chatRepository, analytics }),
    copyMessageLink: makeCopyMessageLink({
      analytics,
      writeText: text => navigator.clipboard.writeText(text)
    }),
    discardRoomSession: makeDiscardRoomSession({ encryption, analytics }),
    fetchTypingNames: makeFetchTypingNames({ chatRepository }),
    fetchRoomMembers: makeFetchRoomMembers({ chatRepository }),
    fetchBotCommands: makeFetchBotCommands({ chatRepository }),
    fetchMyBot: botProvisioning ? makeFetchMyBot({ botProvisioning }) : null,
    recoverMyAssistant: botProvisioning
      ? makeRecoverMyAssistant({ botProvisioning, analytics })
      : null,
    fetchMyAssistantRoomId: botProvisioning
      ? makeFetchMyAssistantRoomId({ botProvisioning, roomManagement })
      : null,
    fetchSharedSettings: userSettings
      ? () => userSettings.fetchSettings()
      : null,
    commonSettingsUrl,
    openMyAssistant: botProvisioning
      ? makeOpenMyAssistant({
          botProvisioning,
          roomManagement,
          encryption,
          analytics
        })
      : null,
    watchMyAssistantKeys: botProvisioning
      ? makeWatchMyAssistantKeys({ botProvisioning, encryption })
      : null,
    inviteMyAssistant: botProvisioning
      ? makeInviteMyAssistant({ botProvisioning, roomManagement, analytics })
      : null,
    notifyTyping: makeNotifyTyping({ chatRepository, now: Date.now }),
    markRoomAsRead,
    markRoomAsUnread: makeMarkRoomAsUnread({ chatRepository, analytics }),
    loadOlderMessages: makeLoadOlderMessages({ chatRepository, analytics }),
    sendAttachment,
    watchNotifications: makeWatchNotifications({ chatRepository, notifier }),
    fetchActivity: makeFetchActivity({ chatRepository }),
    fetchNotificationDevice: makeFetchNotificationDevice({ notifier }),
    saveNotificationDevice: makeSaveNotificationDevice({
      notifier,
      analytics
    }),
    syncWebPush: webPush ? makeSyncWebPush({ ...webPush, notifier }) : null,
    setNotificationLevel: makeSetNotificationLevel({
      chatRepository,
      analytics
    }),
    setRoomTag: makeSetRoomTag({ chatRepository, analytics }),
    ignorePerson: makeIgnorePerson({ chatRepository, analytics }),
    fetchIgnoredUsers: makeFetchIgnoredUsers({ chatRepository }),
    reportMessage: makeReportMessage({ chatRepository, analytics }),
    forwardMessage: makeForwardMessage({ chatRepository, analytics }),
    fetchPins: makeFetchPins({ chatRepository }),
    setPinned: makeSetPinned({ chatRepository, analytics }),
    fetchSavedMessages: makeFetchSavedMessages({ chatRepository }),
    setSaved: makeSetSaved({ chatRepository, analytics }),
    fetchMessageVersions: makeFetchMessageVersions({
      chatRepository,
      analytics
    }),
    fetchMessageReaders: makeFetchMessageReaders({ chatRepository, analytics }),
    fetchNotificationSettings: makeFetchNotificationSettings({
      chatRepository
    }),
    saveNotificationSettings: makeSaveNotificationSettings({
      chatRepository,
      analytics
    }),
    fetchPrivateReceipts: makeFetchPrivateReceipts({ chatRepository }),
    savePrivateReceipts: makeSavePrivateReceipts({
      chatRepository,
      analytics
    }),
    searchContacts: directory
      ? makeSearchContacts({ directory, analytics })
      : null,
    fetchAddressBook: directory ? makeFetchAddressBook({ directory }) : null,
    fetchPerson: directory ? makeFetchPerson({ directory }) : null,
    inviteContact: directory
      ? makeInviteContact({ directory, analytics })
      : null,
    searchMessages: makeSearchMessages({
      chatRepository,
      analytics,
      searchIndex
    }),
    searchAllMessages: makeSearchAllMessages({
      chatRepository,
      searchIndex
    }),
    openAttachment: makeOpenAttachment({ chatRepository, analytics }),
    fetchAttachmentPreview: makeFetchAttachmentPreview({ chatRepository }),
    fetchSharedContent: makeFetchSharedContent({ chatRepository }),
    fetchDeviceSecurity: makeFetchDeviceSecurity({ encryption }),
    verification: makeVerification({ encryption, analytics }),
    fetchDevices: makeFetchDevices({ encryption }),
    removeDevice: makeRemoveDevice({ encryption, analytics }),
    renameDevice: makeRenameDevice({ encryption, analytics }),
    fetchOwnDeviceKey: () => encryption.fetchOwnDeviceKey(),
    resetIdentity: makeResetIdentity({ encryption, analytics, recoveryVault }),
    fetchRecoveryKey: recoveryVault
      ? () => recoveryVault.fetchRecoveryKey()
      : null,
    verifyDevice: makeVerifyDevice({ encryption, analytics }),
    restoreHistory: makeRestoreHistory({ encryption, analytics }),
    setUpRecovery: makeSetUpRecovery({ encryption, analytics }),
    unlockDevice: recoveryVault
      ? makeUnlockDevice({ encryption, recoveryVault })
      : null,
    analytics,
    fetchStatus: presence ? makeFetchStatus({ presence }) : null,
    subscribeStatuses: presence ? l => presence.subscribe(l) : null,
    setStatus: presence ? makeSetStatus({ presence, analytics }) : null,
    createPoll: polls ? makeCreatePoll({ polls, analytics }) : null,
    votePoll: polls ? makeVotePoll({ polls, analytics }) : null,
    endPoll: polls ? makeEndPoll({ polls, analytics }) : null,
    gifs: gifs ?? null,
    sendGif: gifs ? makeSendGif({ gifs, sendAttachment, analytics }) : null,
    subscribe: listener => chatRepository.subscribe(listener)
  }
}
