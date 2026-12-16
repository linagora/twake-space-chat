import { InMemoryNotifier } from '@/adapters/memory/InMemoryNotifier'
import { InMemorySearchIndex } from '@/adapters/memory/InMemorySearchIndex'
import { type AccountPrefs } from '@/application/ports/AccountPrefs'
import { type Analytics } from '@/application/ports/Analytics'
import { type AssistantPanel } from '@/application/ports/AssistantPanel'
import { type AssistantQuestions } from '@/application/ports/AssistantQuestions'
import { type AssistantSuggestions } from '@/application/ports/AssistantSuggestions'
import { type BotAccounts } from '@/application/ports/BotAccounts'
import { type BotProvisioning } from '@/application/ports/BotProvisioning'
import { type CalendarAvailability } from '@/application/ports/CalendarAvailability'
import { type CallFrame } from '@/application/ports/CallFrame'
import { type CallMedia } from '@/application/ports/CallMedia'
import { type Calls } from '@/application/ports/Calls'
import {
  type Change,
  type ChatRepository
} from '@/application/ports/ChatRepository'
import { type ConsentStore } from '@/application/ports/ConsentStore'
import { type ContactNamesCache } from '@/application/ports/ContactNamesCache'
import { type ContactsVisibilityStore } from '@/application/ports/ContactsVisibility'
import { type Directory } from '@/application/ports/Directory'
import { type DriveFiles } from '@/application/ports/DriveFiles'
import { type DrivePicker } from '@/application/ports/DrivePicker'
import { type DriveSaves } from '@/application/ports/DriveSaves'
import { type DriveShareReader } from '@/application/ports/DriveShareReader'
import { type Encryption } from '@/application/ports/Encryption'
import { type Forum } from '@/application/ports/Forum'
import { type Gifs } from '@/application/ports/Gifs'
import { type IntentFetch } from '@/application/ports/IntentFetch'
import { type MailComposer } from '@/application/ports/MailComposer'
import { type MeetingActions } from '@/application/ports/MeetingActions'
import { type MeetingScheduler } from '@/application/ports/MeetingScheduler'
import { type MessageSender } from '@/application/ports/MessageSender'
import { type NotificationRules } from '@/application/ports/NotificationRules'
import { type Notifier } from '@/application/ports/Notifier'
import { type OwnProfile } from '@/application/ports/OwnProfile'
import { type Polls } from '@/application/ports/Polls'
import {
  type Presence,
  type StatusListener
} from '@/application/ports/Presence'
import { type PushPusher } from '@/application/ports/PushPusher'
import { type PushSubscriber } from '@/application/ports/PushSubscriber'
import { type RecoveryVault } from '@/application/ports/RecoveryVault'
import { type RemotePeople } from '@/application/ports/RemotePeople'
import { type RoomList } from '@/application/ports/RoomList'
import { type RoomManagement } from '@/application/ports/RoomManagement'
import { type ScheduledMessages } from '@/application/ports/ScheduledMessages'
import { type Scribe } from '@/application/ports/Scribe'
import { type SearchIndex } from '@/application/ports/SearchIndex'
import { type ServerSearch } from '@/application/ports/ServerSearch'
import { type TaskCreator } from '@/application/ports/TaskCreator'
import { type TaskEditor } from '@/application/ports/TaskEditor'
import { type TaskReader } from '@/application/ports/TaskReader'
import { type Timelines } from '@/application/ports/Timelines'
import { type UserSettings } from '@/application/ports/UserSettings'
import { type Verification } from '@/application/ports/Verification'
import {
  makeAnalyticsConsent,
  makeTrackPage,
  makeTrackUiAction
} from '@/application/useCases/analyticsConsent'
import {
  makeActivateMyAssistant,
  makeFetchMyBot,
  makeFetchMyBotAgain,
  makeRecoverMyAssistant,
  makeAnswerAssistantRequest,
  makeInviteMyAssistant,
  makeRemoveAssistant,
  makeRequestMyAssistant,
  makeAskAssistant,
  makeOpenMyAssistant,
  makeOpenMyAssistantUntracked,
  makeFetchMyAssistantRoomId,
  makeWatchMyAssistantKeys
} from '@/application/useCases/assistant'
import {
  makeDismissedQuestions,
  makeQuestionPopups,
  makeWatchQuestions
} from '@/application/useCases/assistantQuestions'
import {
  makeFetchAssistantSuggestions,
  makeSetAssistantSuggestions
} from '@/application/useCases/assistantSuggestions'
import {
  makeCancelAttachment,
  makeFetchAttachmentPreview,
  makeFetchAttachmentStreamUrl,
  makeFetchMediaAuth,
  makeFetchSharedContent,
  makeOpenAttachment,
  makeSendAttachment,
  makeSendUploadedAttachments,
  makeUploadAttachment
} from '@/application/useCases/attachments'
import { makeFetchBotCommands } from '@/application/useCases/botCommands'
import { makeFetchBusyUntil } from '@/application/useCases/busy'
import { makeCallControls } from '@/application/useCases/calls'
import {
  makeFetchComposerStyle,
  makeSaveComposerStyle
} from '@/application/useCases/composerStyleActions'
import {
  makeContactNames,
  nameOf,
  renameMessage,
  renamePeople,
  renameSenders,
  renameThread,
  type ContactNames
} from '@/application/useCases/contactNames'
import {
  makeFetchContactsVisibility,
  makeSetContactsVisibility
} from '@/application/useCases/contactsVisibility'
import { makeCopyMessageLink } from '@/application/useCases/copyMessageLink'
import {
  makeFetchDeviceSecurity,
  makeFetchDeviceVerified,
  makeRestoreHistory,
  makeSetUpRecovery,
  makeVerifyDevice
} from '@/application/useCases/deviceSecurity'
import {
  makeBlockDevice,
  makeFetchDevices,
  makeRemoveDevice,
  makeRenameDevice,
  makeResetIdentity
} from '@/application/useCases/devices'
import {
  makeFetchMeetingAttendees,
  makeAddContact,
  makeFetchPerson,
  makeFetchSentInvitations,
  makeRemoveContact,
  makeUpdateContact,
  makeInviteContact,
  makeSearchContacts,
  makeFetchAddressBook
} from '@/application/useCases/directory'
import { makeDiscardRoomSession } from '@/application/useCases/discardRoomSession'
import { makeWatchDoNotDisturbPresence } from '@/application/useCases/doNotDisturbPresence'
import { makeDriveSaves } from '@/application/useCases/driveSaves'
import { makeFetchChannelThreads } from '@/application/useCases/fetchChannelThreads'
import { makeFetchChatView } from '@/application/useCases/fetchChatView'
import { makeFetchFirstMessageId } from '@/application/useCases/fetchFirstMessageId'
import { makeFetchLinkedMessage } from '@/application/useCases/fetchLinkedMessage'
import { makeFetchRoomList } from '@/application/useCases/fetchRoomList'
import { makeFetchSpaceRoomSummaries } from '@/application/useCases/fetchSpaceRoomSummaries'
import { makeFetchUnreadThreads } from '@/application/useCases/fetchUnreadThreads'
import { makeForum } from '@/application/useCases/forum'
import { makeSendGif } from '@/application/useCases/gifs'
import { makeLoadNewerMessages } from '@/application/useCases/loadNewerMessages'
import { makeLoadOlderMessages } from '@/application/useCases/loadOlderMessages'
import {
  makeMarkRoomAsRead,
  makeMarkRoomAsUnread,
  makeReadOnScreen,
  makeMarkSpaceAsRead
} from '@/application/useCases/markRoomAsRead'
import {
  makeFetchLinkPreview,
  makeFetchMedia
} from '@/application/useCases/media'
import {
  makeDeleteMessage,
  makeDiscardMessage,
  makeRetryMessage,
  makeEditMessage,
  makeToggleReaction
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
  makeSetSaved
} from '@/application/useCases/messageExtras'
import { makeMoveToSpace } from '@/application/useCases/moveToSpace'
import { makeMoveToThread } from '@/application/useCases/moveToThread'
import {
  makeFetchSyncState,
  makeFetchRoomListProgress,
  makeLoadMoreRooms,
  makeSearchAllRooms,
  makeOpenRoom
} from '@/application/useCases/navigation'
import {
  makeAnswerNewDevices,
  makeWatchNewDevices
} from '@/application/useCases/newDevices'
import { makeSaveNotificationSchedule } from '@/application/useCases/notificationSchedule'
import {
  makeFetchActivity,
  makeFetchNotificationDevice,
  makeSaveDoNotDisturb,
  makeSaveNotificationDevice,
  makeShowTestNotification,
  makeTellIncomingCall,
  makeWatchNotifications
} from '@/application/useCases/notifications'
import { makeOpenAssistantPanel } from '@/application/useCases/openAssistantPanel'
import { makeSaveOwnProfile } from '@/application/useCases/ownProfile'
import {
  makeAnswerFollowRequest,
  makeFetchFollowRequests,
  makeFetchPageStyle,
  makeFetchPublicPages,
  makeFollowPage,
  makeSavePageStyle
} from '@/application/useCases/pages'
import {
  makeFetchPersonalizedSteps,
  makeSavePersonalizedSteps
} from '@/application/useCases/personalizedSteps'
import {
  makeCreatePoll,
  makeEditPoll,
  makeEndPoll,
  makeVotePoll
} from '@/application/useCases/polls'
import {
  makeApproveIdentity,
  makeFetchIdentityWarnings,
  makeFetchIdentityNeedsApproval,
  makeTrackProfileOpened
} from '@/application/useCases/profile'
import {
  makeFetchTimelineUnread,
  makeFetchUnreadMentions
} from '@/application/useCases/readRoomUnread'
import {
  makeFetchNotificationSettings,
  makeSaveNotificationSettings,
  makeFetchPrivateReceipts,
  makeSavePrivateReceipts,
  makeFetchAutoplay,
  makeSaveAutoplay,
  makeFetchAutoTranslate,
  makeSaveAutoTranslate,
  makeDeleteChat,
  makeUndeleteChat,
  makeSetNotificationLevel,
  makeSetRoomTag,
  makeSetRoomFolder,
  makeFetchFolders,
  makeSaveFolders
} from '@/application/useCases/roomActions'
import {
  makeAcceptInvites,
  makeAnswerInvite,
  makeCreateRoom,
  makeFinishNewRoom,
  makeSetChannelGifs,
  makeSetMembersAddChannels,
  makeSetChannelScribe,
  makeEncryptRoom,
  makeSetChannelPublicPage,
  makeSetChannelSuggestions,
  makeFetchArchive,
  makeFetchInvites,
  makeForgetRoom,
  makeFetchMembers,
  makeFetchPermissions,
  makeFetchActionLevels,
  makeFetchAllPublicRooms,
  makeFetchPublicRooms,
  makeFetchRoomPreview,
  makeFetchSpaceChildren,
  makeInviteMember,
  makeJoinRoom,
  makeLeaveRoom,
  makeBanMember,
  makeFetchBannedMembers,
  makeRemoveMember,
  makeReportRoom,
  makeSetMemberReadOnly,
  makeTransferOwnership,
  makeUnbanMember,
  makeSetMemberRole,
  makeSaveRoomAvatar,
  makeSaveRoomAccess,
  makeSaveRoomSettings,
  makeFetchRoomAccess,
  makeStartDirectChat,
  makeOpenMyNotes,
  makeFetchConversationOf,
  makeAdoptConversation
} from '@/application/useCases/roomManagement'
import { makeRoomMeetings } from '@/application/useCases/roomMeetings'
import {
  makeApplyExpiredMutes,
  makeFetchRoomNotificationPrefs,
  makeNextMuteEnd,
  makeSetRoomNotificationPrefs
} from '@/application/useCases/roomNotificationPrefs'
import { makeScheduledMessages } from '@/application/useCases/scheduledMessages'
import { makeGuardedScribe } from '@/application/useCases/scribe'
import {
  makeSearchAllMessages,
  makeSearchMessages,
  makeSearchOlderMessages
} from '@/application/useCases/search'
import { makeSendMessage } from '@/application/useCases/sendMessage'
import {
  makeFindMailSender,
  makeShareMail
} from '@/application/useCases/shareMail'
import {
  makeFetchPresence,
  makeFetchStatus,
  makeSetPreset,
  makeSetStatus
} from '@/application/useCases/status'
import { makeOpenSupport } from '@/application/useCases/support'
import {
  makeFetchThreadMessages,
  makeFetchThreadFollow,
  makeFetchThreadResolution,
  makeReplyInThread,
  makeSaveThreadPref,
  makeSaveThreadResolved,
  makeTrackThreadOpened
} from '@/application/useCases/threads'
import {
  makeFetchTypingNames,
  makeNotifyTyping
} from '@/application/useCases/typing'
import {
  makeCheckKeptKey,
  makeUnlockDevice
} from '@/application/useCases/unlockDevice'
import { makeVerification } from '@/application/useCases/verification'
import { makeSyncWebPush } from '@/application/useCases/webPush'
import { type MeetFeatures } from '@/domain/twakeServices'
import { type WebPushConfig } from '@/domain/webPush'

import { lazyBots } from './lazyBots'
import { startIntentService } from './startIntentService'

/** The only place where the use cases get their ports. */
// eslint-disable-next-line @typescript-eslint/explicit-function-return-type -- its return type is ChatApp
export function createChatApp(deps: {
  chatRepository: ChatRepository
  timelines: Timelines
  messageSender: MessageSender
  notificationRules: NotificationRules
  accountPrefs: AccountPrefs
  roomList: RoomList
  roomManagement: RoomManagement
  encryption: Encryption
  verification: Verification
  analytics: Analytics
  /** Absent without a ToM server. */
  directory?: Directory
  /** The ToM of other servers (D953); with `ownUserId`, absent in tests. */
  remotePeople?: RemotePeople
  ownUserId?: string
  botProvisioning?: BotProvisioning
  /** The listener of the suggestions (D74); absent without one in the well-known. */
  suggestionsUserId?: string | null
  /** The side service account of the well-known, invited when a call starts. */
  sideServiceUserId?: string | null
  /** Absent without a ToM server. */
  recoveryVault?: RecoveryVault
  /** Absent without ToM or without common settings (D38). */
  userSettings?: UserSettings
  /** Absent without ToM: the visibility of the e-mail and phone is not offered (D78). */
  contactsVisibility?: ContactsVisibilityStore
  /** Absent without ToM: the switch of the suggestions is not offered (D139). */
  assistantSuggestions?: AssistantSuggestions
  /** Absent without a side service or a Twake SSO session: no bot accounts (D946). */
  botAccounts?: BotAccounts
  /** Absent in tests: no card for the question of the assistant (D193). */
  assistantQuestions?: AssistantQuestions
  commonSettingsUrl?: string | null
  /** Absent in tests: the names of the contacts are read at each start. */
  contactNamesCache?: ContactNamesCache
  /** The messages read on this device, for the search of encrypted rooms. */
  searchIndex?: SearchIndex
  serverSearch?: ServerSearch
  /** Absent in tests: nothing is shown nor played. */
  notifier?: Notifier
  /** Absent without an analytics endpoint: nothing is asked. */
  consentStore?: ConsentStore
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
  /** Where Meet is, to tell its rooms among the links of the messages (D30). */
  meetUrl?: string | null
  /** The Matrix id of the support contact; absent: no « Contact support » (D12). */
  supportContact?: string | null
  /** Bans in the members of a room (B2C); off when absent (D252). */
  bansEnabled?: boolean
  /**
   * The homeserver applies the notification schedule (well-known
   * `quiet_hours`, D764); off when absent: the settings offer none (D768).
   */
  quietHoursEnabled?: boolean
  /** Absent without Twake Drive and the Twake SSO (D36). */
  drivePicker?: DrivePicker
  /** Absent without Twake Drive and the Twake SSO: no « To Twake Drive ». */
  driveFiles?: DriveFiles
  /** Absent in tests: no message was saved to Drive. */
  driveSaves?: DriveSaves
  /** Absent without the stack of the workplace and the Twake SSO (D53). */
  scribe?: Scribe
  /** Absent without the stack of the workplace and the Twake SSO (D933). */
  assistantPanel?: AssistantPanel
  /** Absent without the stack of the workplace and the Twake SSO (D65). */
  mailComposer?: MailComposer
  /** Absent without the stack of the workplace: the page `/intents` cannot read its intent. */
  intentFetch?: IntentFetch
  /** Absent without the stack of the workplace and the Twake SSO (D672). */
  meetingScheduler?: MeetingScheduler
  /** Absent without the stack of the workplace and the Twake SSO. */
  taskCreator?: TaskCreator
  /** Absent without Twake Tasks and the Twake SSO: no card of a task. */
  taskReader?: TaskReader
  driveShareReader?: DriveShareReader
  /** Absent without Twake Tasks and the Twake SSO: a card of a task is read only. */
  taskEditor?: TaskEditor
  /** Absent until an adapter draws the call of Meet in a frame (D657). */
  callFrame?: CallFrame
  /** Absent without the API of Twake Calendar: no busy line. */
  calendarAvailability?: CalendarAvailability
  /** Absent in tests: no status, no polls (D54). */
  presence?: Presence
  polls?: Polls
  /** Absent in tests: no room is a forum. */
  forum?: Forum
  /** Absent in tests: no scheduled messages (#1185). */
  scheduledMessages?: ScheduledMessages
  /** Absent in tests: no edit of the user's own profile (D239). */
  ownProfile?: OwnProfile
  /** Absent without a ToM server (D63). */
  gifs?: Gifs
}) {
  const {
    chatRepository,
    timelines,
    messageSender,
    notificationRules,
    accountPrefs,
    roomList,
    roomManagement,
    encryption,
    verification,
    analytics,
    directory,
    remotePeople,
    ownUserId,
    botProvisioning,
    suggestionsUserId = null,
    sideServiceUserId = null,
    recoveryVault,
    userSettings,
    contactsVisibility,
    assistantSuggestions,
    botAccounts,
    assistantQuestions,
    commonSettingsUrl = null,
    contactNamesCache,
    consentStore,
    webPush,
    calls,
    callMedia,
    meetingActions,
    meetFeatures,
    meetUrl = null,
    supportContact,
    bansEnabled = false,
    quietHoursEnabled = false,
    drivePicker,
    driveFiles,
    driveSaves,
    scribe,
    assistantPanel,
    mailComposer,
    intentFetch,
    meetingScheduler,
    taskCreator,
    taskReader,
    driveShareReader,
    taskEditor,
    callFrame,
    calendarAvailability,
    presence,
    polls,
    forum,
    scheduledMessages,
    ownProfile,
    gifs,
    notifier = new InMemoryNotifier()
  } = deps
  const readOnScreen = makeReadOnScreen({ chatRepository, roomList, analytics })
  const markRoomAsRead = makeMarkRoomAsRead({
    chatRepository,
    roomList,
    analytics
  })
  const manage = { roomManagement, analytics, roomList }
  const contactNames = makeContactNames({
    directory: directory ?? null,
    cache: contactNamesCache
  })
  // Read while the sync starts: no list waits for ToM (D302)
  void contactNames.read()
  // A change to the address book shows in the names at the next read
  const renames =
    <A extends unknown[], R>(
      run: (...args: A) => Promise<R>
    ): ((...args: A) => Promise<R>) =>
    async (...args) => {
      const result = await run(...args)
      contactNames.reset()
      // Fetched now, so that the screens that read next find the new names
      void contactNames.read()
      return result
    }
  // What a use case answers, under the names the user gave their contacts
  const named =
    <A extends unknown[], R>(
      run: (...args: A) => Promise<R>,
      rename: (result: R, names: ContactNames) => R
    ): ((...args: A) => Promise<R>) =>
    async (...args) => {
      const [result, names] = await Promise.all([
        run(...args),
        contactNames.read()
      ])
      return names.size === 0 ? result : rename(result, names)
    }
  const renameHits = <T extends { senderId: string; senderName: string }>(
    hits: readonly T[],
    names: ContactNames
  ): readonly T[] =>
    hits.map(hit => ({
      ...hit,
      senderName: nameOf(names, hit.senderId, hit.senderName)
    }))
  const sendAttachment = makeSendAttachment({
    chatRepository,
    messageSender,
    analytics
  })
  // Without an index of the device, what this page has read
  const searchIndex = deps.searchIndex ?? new InMemorySearchIndex()
  const openingDeps = { roomManagement, encryption }
  const openMyAssistant = botProvisioning
    ? makeOpenMyAssistant({ ...openingDeps, botProvisioning, analytics })
    : null
  // Asking and activating open the room on the way: not an opening by the user
  const openQuietly = botProvisioning
    ? makeOpenMyAssistantUntracked({ ...openingDeps, botProvisioning })
    : null
  const fetchChatView = makeFetchChatView({
    timelines,
    accountPrefs,
    contactNames: contactNames.readQuick,
    suggestionsUserId,
    sideServiceUserId
  })
  const fetchThreadMessages = named(
    makeFetchThreadMessages({ timelines }),
    (messages, names) => messages && renameSenders(messages, names)
  )
  const requestIntent: IntentFetch = (method, path, body) =>
    intentFetch
      ? intentFetch(method, path, body)
      : Promise.reject(new Error('no_workplace'))
  return {
    meetUrl,
    bansEnabled,
    quietHoursEnabled,
    /** Null without Twake Drive and the Twake SSO (D36): no Drive button. */
    drivePicker: drivePicker ?? null,
    /** Null without Twake Drive and the Twake SSO: no « To Twake Drive ». */
    driveFiles: driveFiles ?? null,
    /** Null without the stack of the workplace and the Twake SSO (D53). */
    scribe: scribe ? makeGuardedScribe(scribe, roomList) : null,
    /**
     * Opens Twake Assistant beside a room, on its messages (D933); null
     * without the stack of the workplace: no button.
     */
    openAssistantPanel: assistantPanel
      ? makeOpenAssistantPanel({
          assistantPanel,
          roomList,
          timelines,
          fetchChatView,
          fetchThreadMessages,
          analytics
        })
      : null,
    /**
     * Null without the stack of the workplace and the Twake SSO (D65): « Send
     * an e-mail » opens Twake Mail in a tab.
     */
    mailComposer: mailComposer ?? null,
    /**
     * The service of the intent the page `/intents` serves, its requests made
     * with the token of the stack of the workplace; rejects (`no_workplace`)
     * without it.
     */
    startIntentService: () => startIntentService(requestIntent),
    /**
     * Null without the stack of the workplace (D672): « Schedule a meeting »
     * opens Twake Calendar in a tab.
     */
    meetingScheduler: meetingScheduler ?? null,
    /** Null without the stack of the workplace: Twake Tasks opens in a tab. */
    taskCreator: taskCreator ?? null,
    /** Null without Twake Tasks and the Twake SSO: no card of a task. */
    taskReader: taskReader ?? null,
    /** Null without Twake Tasks and the Twake SSO: a card of a task is read only. */
    taskEditor: taskEditor ?? null,
    /** Null without Twake Drive: no card of a share. */
    driveShareReader: driveShareReader ?? null,
    /** Null without an adapter: the call stays the native view (D657). */
    callFrame: callFrame ?? null,
    /** GIFs through twake-common-proxy (D63); null without it. */
    gifs: gifs ?? null,
    /** Calls the listener after any change, with what changed; returns the unsubscribe function. */
    subscribe: (listener: (changes: readonly Change[]) => void) =>
      chatRepository.subscribe(listener),
    rooms: {
      createRoom: makeCreateRoom({ ...manage, suggestionsUserId }),
      finishNewRoom: makeFinishNewRoom(manage),
      moveToSpace: makeMoveToSpace(manage),
      /** Null without a listener in the well-known (D74): no section. */
      channelSuggestions: suggestionsUserId
        ? {
            userId: suggestionsUserId,
            set: makeSetChannelSuggestions({ ...manage, suggestionsUserId })
          }
        : null,
      setChannelGifs: makeSetChannelGifs(manage),
      setMembersAddChannels: makeSetMembersAddChannels(manage),
      setChannelScribe: makeSetChannelScribe(manage),
      encryptRoom: makeEncryptRoom({ ...manage, suggestionsUserId }),
      setChannelPublicPage: makeSetChannelPublicPage(manage),
      startDirectChat: makeStartDirectChat(manage),
      openMyNotes: makeOpenMyNotes(manage),
      fetchConversationOf: makeFetchConversationOf(manage),
      adoptConversation: makeAdoptConversation(manage),
      fetchInvites: makeFetchInvites(manage),
      acceptInvites: makeAcceptInvites(manage),
      answerInvite: makeAnswerInvite(manage),
      joinRoom: makeJoinRoom(manage),
      leaveRoom: makeLeaveRoom(manage),
      fetchArchive: makeFetchArchive(manage),
      forgetRoom: makeForgetRoom(manage),
      reportRoom: makeReportRoom(manage),
      fetchPermissions: makeFetchPermissions(manage),
      fetchActionLevels: makeFetchActionLevels(manage),
      saveRoomSettings: makeSaveRoomSettings(manage),
      fetchRoomAccess: makeFetchRoomAccess(manage),
      saveRoomAccess: makeSaveRoomAccess(manage),
      saveRoomAvatar: makeSaveRoomAvatar(manage),
      fetchSpaceChildren: makeFetchSpaceChildren(manage),
      fetchPublicRooms: makeFetchPublicRooms(manage),
      fetchRoomPreview: makeFetchRoomPreview(manage),
      fetchAllPublicRooms: makeFetchAllPublicRooms(manage),
      markSpaceAsRead: makeMarkSpaceAsRead({
        roomList,
        analytics,
        markRoomAsRead
      }),
      fetchRoomList: makeFetchRoomList({
        chatRepository,
        roomList,
        accountPrefs,
        contactNames: contactNames.readQuick
      }),
      fetchSyncState: makeFetchSyncState({ chatRepository }),
      openRoom: makeOpenRoom({ chatRepository, roomList, analytics }),
      loadMoreRooms: makeLoadMoreRooms({ roomList, analytics }),
      fetchRoomListProgress: makeFetchRoomListProgress({ roomList }),
      searchAllRooms: makeSearchAllRooms({ chatRepository }),
      fetchSpaceRoomSummaries: makeFetchSpaceRoomSummaries({ roomList }),
      markRoomAsRead,
      readOnScreen,
      fetchTimelineUnread: makeFetchTimelineUnread({ roomList }),
      fetchUnreadMentions: makeFetchUnreadMentions({ roomList }),
      markRoomAsUnread: makeMarkRoomAsUnread({ roomList, analytics }),
      setNotificationLevel: makeSetNotificationLevel({
        notificationRules,
        roomList,
        analytics
      }),
      applyExpiredMutes: makeApplyExpiredMutes({
        roomList,
        notificationRules
      }),
      nextMuteEnd: makeNextMuteEnd({ roomList }),
      setRoomTag: makeSetRoomTag({ roomList, analytics }),
      fetchRoomNotificationPrefs: makeFetchRoomNotificationPrefs({ roomList }),
      setRoomNotificationPrefs: makeSetRoomNotificationPrefs({
        roomList,
        analytics
      }),
      setRoomFolder: makeSetRoomFolder({ roomList, analytics }),
      fetchFolders: makeFetchFolders({ accountPrefs }),
      saveFolders: makeSaveFolders({ accountPrefs, analytics }),
      deleteChat: makeDeleteChat({
        accountPrefs,
        roomList,
        analytics,
        markRoomAsRead
      }),
      undeleteChat: makeUndeleteChat({ accountPrefs, analytics })
    },
    members: {
      inviteMember: makeInviteMember(manage),
      removeMember: makeRemoveMember(manage),
      banMember: makeBanMember(manage),
      unbanMember: makeUnbanMember(manage),
      transferOwnership: makeTransferOwnership(manage),
      setMemberReadOnly: makeSetMemberReadOnly(manage),
      fetchBannedMembers: makeFetchBannedMembers(manage),
      setMemberRole: makeSetMemberRole(manage),
      fetchMembers: named(makeFetchMembers(manage), renamePeople),
      fetchMeetingAttendees: makeFetchMeetingAttendees({
        roomManagement,
        directory: directory ?? null
      }),
      ignorePerson: makeIgnorePerson({ timelines, analytics }),
      fetchIgnoredUsers: makeFetchIgnoredUsers({ timelines })
    },
    pages: {
      fetchPublicPages: makeFetchPublicPages(manage),
      followPage: makeFollowPage(manage),
      fetchFollowRequests: makeFetchFollowRequests(manage),
      answerFollowRequest: makeAnswerFollowRequest(manage),
      fetchPageStyle: makeFetchPageStyle(manage),
      savePageStyle: makeSavePageStyle(manage)
    },
    messages: {
      fetchChatView,
      sendMessage: makeSendMessage({ messageSender, analytics }),
      /** An e-mail shared from Twake Mail, posted in a room (contract C4). */
      shareMail: makeShareMail({
        messageSender,
        startDirectChat: makeStartDirectChat(manage),
        analytics
      }),
      editMessage: makeEditMessage({ messageSender, analytics }),
      deleteMessage: makeDeleteMessage({ messageSender, analytics }),
      moveToThread: makeMoveToThread({ messageSender, analytics }),
      retryMessage: makeRetryMessage({ messageSender, analytics }),
      discardMessage: makeDiscardMessage({ messageSender, analytics }),
      toggleReaction: makeToggleReaction({ messageSender, analytics }),
      copyMessageLink: makeCopyMessageLink({
        analytics,
        writeText: text => navigator.clipboard.writeText(text),
        origin: () => window.location.origin
      }),
      fetchTypingNames: makeFetchTypingNames({
        timelines,
        contactNames: contactNames.read
      }),
      fetchBotCommands: makeFetchBotCommands({ timelines }),
      notifyTyping: makeNotifyTyping({ timelines, now: Date.now }),
      loadOlderMessages: makeLoadOlderMessages({ timelines, analytics }),
      loadNewerMessages: makeLoadNewerMessages({ timelines }),
      fetchFirstMessageId: makeFetchFirstMessageId({ timelines }),
      reportMessage: makeReportMessage({ messageSender, analytics }),
      forwardMessage: makeForwardMessage({ messageSender, analytics }),
      fetchPins: named(makeFetchPins({ chatRepository }), (pins, names) => ({
        ...pins,
        messages: renameSenders(pins.messages, names)
      })),
      fetchLinkedMessage: named(
        makeFetchLinkedMessage({ chatRepository }),
        (linked, names) =>
          linked && {
            ...linked,
            senderName: nameOf(names, linked.senderId, linked.senderName)
          }
      ),
      setPinned: makeSetPinned({ chatRepository, analytics }),
      fetchSavedMessages: named(
        makeFetchSavedMessages({ accountPrefs }),
        (saved, names) =>
          saved.map(entry => ({
            ...entry,
            message: entry.message && renameMessage(entry.message, names)
          }))
      ),
      setSaved: makeSetSaved({ accountPrefs, analytics }),
      fetchMessageVersions: makeFetchMessageVersions({
        timelines,
        analytics
      }),
      fetchMessageReaders: named(
        makeFetchMessageReaders({ timelines, analytics }),
        renamePeople
      ),
      searchMessages: named(
        makeSearchMessages({
          timelines,
          accountPrefs,
          analytics,
          searchIndex,
          roomList,
          serverSearch: deps.serverSearch
        }),
        (result, names) =>
          result.ok
            ? { ...result, messages: renameHits(result.messages, names) }
            : result
      ),
      searchOlderMessages: named(
        makeSearchOlderMessages({
          timelines,
          accountPrefs,
          analytics,
          searchIndex
        }),
        (result, names) =>
          result.ok
            ? { ...result, messages: renameHits(result.messages, names) }
            : result
      ),
      /** Spotchat: the messages of every room this device has read. */
      searchAllMessages: named(
        makeSearchAllMessages({
          timelines,
          accountPrefs,
          searchIndex,
          analytics
        }),
        renameHits
      ),
      /** Polls (D54); null without them (tests). */
      createPoll: polls ? makeCreatePoll({ polls, analytics }) : null,
      votePoll: polls ? makeVotePoll({ polls, analytics }) : null,
      endPoll: polls ? makeEndPoll({ polls, analytics }) : null,
      editPoll: polls ? makeEditPoll({ polls, analytics }) : null,
      ...makeDriveSaves({ driveSaves }),
      sendGif: gifs ? makeSendGif({ gifs, sendAttachment, analytics }) : null
    },
    /** The meetings associated with a room (lot 3 of Meetings in Chat). */
    meetings: makeRoomMeetings({ chatRepository, analytics }),
    /** « Schedule message » (#1185); null without the port (tests). */
    scheduled: scheduledMessages
      ? makeScheduledMessages({ scheduledMessages, analytics })
      : null,
    attachments: {
      fetchMedia: makeFetchMedia({ chatRepository }),
      fetchLinkPreview: makeFetchLinkPreview({ chatRepository }),
      sendAttachment,
      uploadAttachment: makeUploadAttachment({
        chatRepository,
        messageSender,
        analytics
      }),
      sendUploadedAttachments: makeSendUploadedAttachments({
        messageSender,
        analytics
      }),
      cancelAttachment: makeCancelAttachment({ messageSender }),
      openAttachment: makeOpenAttachment({ chatRepository, analytics }),
      fetchAttachmentPreview: makeFetchAttachmentPreview({ chatRepository }),
      fetchAttachmentStreamUrl: makeFetchAttachmentStreamUrl({
        chatRepository
      }),
      fetchMediaAuth: makeFetchMediaAuth({ chatRepository }),
      fetchSharedContent: makeFetchSharedContent({ timelines })
    },
    forum: makeForum({ forum, accountPrefs, analytics }),
    threads: {
      fetchThreadMessages,
      trackThreadOpened: makeTrackThreadOpened({ analytics }),
      fetchUnreadThreads: makeFetchUnreadThreads({ roomList }),
      replyInThread: makeReplyInThread({ messageSender, analytics }),
      fetchThreadResolution: makeFetchThreadResolution({ timelines }),
      saveThreadResolved: makeSaveThreadResolved({ timelines, analytics }),
      fetchThreadFollow: makeFetchThreadFollow({ accountPrefs }),
      saveThreadPref: makeSaveThreadPref({ accountPrefs, analytics }),
      fetchChannelThreads: named(
        makeFetchChannelThreads({
          chatRepository,
          accountPrefs
        }),
        (threads, names) => threads.map(thread => renameThread(thread, names))
      )
    },
    calls: {
      /** Null without calls (tests): the screens hide the call button. */
      callControls:
        calls && callMedia
          ? makeCallControls({
              calls,
              callMedia,
              roomList,
              analytics,
              meetingActions,
              meetFeatures,
              callFrame,
              meetUrl,
              sideServiceUserId,
              roomManagement
            })
          : null
    },
    contacts: {
      /**
       * User id to the name the user gave that contact (D302); empty without
       * ToM. The pills of mentions in messages read it.
       */
      fetchContactNames: contactNames.read,
      /** Null when the homeserver has no ToM server: the screens hide contacts. */
      searchContacts: directory
        ? makeSearchContacts({ directory, analytics })
        : null,
      /** Null without ToM: no contacts screen to fill. */
      fetchAddressBook: directory ? makeFetchAddressBook({ directory }) : null,
      /** Null without ToM: the person of Chat whose e-mail is the sender's. */
      findMailSender: directory ? makeFindMailSender({ directory }) : null,
      fetchPerson: directory
        ? remotePeople && ownUserId
          ? makeFetchPerson({ directory, remotePeople, ownUserId })
          : (userId: string) => directory.fetchContact(userId)
        : null,
      addContact: directory
        ? renames(makeAddContact({ directory, analytics }))
        : null,
      updateContact: directory
        ? renames(makeUpdateContact({ directory, analytics }))
        : null,
      removeContact: directory
        ? renames(makeRemoveContact({ directory, analytics }))
        : null,
      fetchSentInvitations: directory
        ? makeFetchSentInvitations({ directory })
        : null,
      inviteContact: directory
        ? makeInviteContact({ directory, analytics })
        : null,
      /** Who sees the e-mail and phone of the user (D78); null without ToM. */
      fetchContactsVisibility: contactsVisibility
        ? makeFetchContactsVisibility({ contactsVisibility })
        : null,
      setContactsVisibility: contactsVisibility
        ? makeSetContactsVisibility({ contactsVisibility, analytics })
        : null
    },
    assistant: {
      /** The assistant of the user (D27); null without ToM. */
      fetchMyBot: botProvisioning ? makeFetchMyBot({ botProvisioning }) : null,
      /** ToM again, once the assistant left its room; null without ToM. */
      fetchMyBotAgain: botProvisioning
        ? makeFetchMyBotAgain({ botProvisioning })
        : null,
      /** Asks for the identity of the assistant back (D27); null without ToM. */
      recoverMyAssistant: botProvisioning
        ? makeRecoverMyAssistant({ botProvisioning, analytics })
        : null,
      /** Null without ToM: no assistant to keep at the top of the list. */
      fetchMyAssistantRoomId: botProvisioning
        ? makeFetchMyAssistantRoomId({ botProvisioning, roomManagement })
        : null,
      openMyAssistant,
      /** Creates the assistant on request, then opens its room (D98). */
      activateMyAssistant:
        botProvisioning && openQuietly
          ? makeActivateMyAssistant({
              botProvisioning,
              openMyAssistant: openQuietly,
              analytics
            })
          : null,
      /** Sends a message to the assistant, on request only (D74). */
      askAssistant: openQuietly
        ? makeAskAssistant({
            openMyAssistant: openQuietly,
            timelines,
            messageSender,
            analytics
          })
        : null,
      /** Trusts the assistant again on new keys (D27); null without ToM. */
      watchMyAssistantKeys: botProvisioning
        ? makeWatchMyAssistantKeys({ botProvisioning, encryption })
        : null,
      inviteMyAssistant: botProvisioning
        ? makeInviteMyAssistant({ botProvisioning, roomManagement, analytics })
        : null,
      /** Asks the other member of an encrypted direct conversation first (D132). */
      requestMyAssistant: botProvisioning
        ? makeRequestMyAssistant({ botProvisioning, roomManagement, analytics })
        : null,
      answerAssistantRequest: makeAnswerAssistantRequest({
        roomManagement,
        analytics
      }),
      removeAssistant: makeRemoveAssistant({ roomManagement, analytics }),
      ...makeDismissedQuestions({ accountPrefs, analytics }),
      ...makeQuestionPopups({ accountPrefs, analytics }),
      /** The open yes/no question of the assistant room, live (D193); null without ToM. */
      watchQuestions:
        botProvisioning && assistantQuestions
          ? makeWatchQuestions({
              botProvisioning,
              roomManagement,
              chatRepository,
              assistantQuestions
            })
          : null,
      /** Whether the assistant suggests from channels (D139); null without ToM. */
      fetchSuggestions: assistantSuggestions
        ? makeFetchAssistantSuggestions({ assistantSuggestions })
        : null,
      setSuggestions: assistantSuggestions
        ? makeSetAssistantSuggestions({ assistantSuggestions, analytics })
        : null
    },
    encryption: {
      fetchIdentityNeedsApproval: makeFetchIdentityNeedsApproval({
        encryption
      }),
      approveIdentity: makeApproveIdentity({ encryption, analytics }),
      subscribeIdentityChange: (userId: string, listener: () => void) =>
        encryption.subscribeIdentityChange(userId, listener),
      fetchIdentityWarnings: named(
        makeFetchIdentityWarnings({ roomManagement, encryption }),
        renamePeople
      ),
      discardRoomSession: makeDiscardRoomSession({ encryption, analytics }),
      fetchDeviceSecurity: makeFetchDeviceSecurity({ encryption }),
      /** Whether the crypto verified a device: the badge of the assistant reads it. */
      fetchDeviceVerified: makeFetchDeviceVerified({ encryption }),
      verification: makeVerification({
        verification,
        roomManagement,
        analytics
      }),
      fetchDevices: makeFetchDevices({ encryption }),
      removeDevice: makeRemoveDevice({ encryption, analytics }),
      renameDevice: makeRenameDevice({ encryption, analytics }),
      blockDevice: makeBlockDevice({ encryption, analytics }),
      /** A device of the account this browser has not seen (D14). */
      watchNewDevices: makeWatchNewDevices({ encryption }),
      answerNewDevices: makeAnswerNewDevices({ analytics }),
      /** The public key of this device, to compare it with what another client shows. */
      fetchOwnDeviceKey: () => encryption.fetchOwnDeviceKey(),
      resetIdentity: makeResetIdentity({
        encryption,
        analytics,
        recoveryVault
      }),
      /**
       * The recovery key ToM keeps for the user (D14), to copy it; null without
       * ToM. Never keep what it returns longer than the copy.
       */
      fetchRecoveryKey: recoveryVault
        ? () => recoveryVault.fetchRecoveryKey()
        : null,
      /** Whether that key still opens the secret storage (#1571); null without ToM. */
      checkKeptKey: recoveryVault
        ? makeCheckKeptKey({ encryption, recoveryVault })
        : null,
      verifyDevice: makeVerifyDevice({ encryption, analytics }),
      restoreHistory: makeRestoreHistory({ encryption, analytics }),
      setUpRecovery: makeSetUpRecovery({ encryption, analytics }),
      /** Null without a vault (no ToM server): the user enters their key. */
      unlockDevice: recoveryVault
        ? makeUnlockDevice({ encryption, recoveryVault })
        : null
    },
    notifications: {
      watchNotifications: makeWatchNotifications({
        chatRepository,
        notificationRules,
        roomList,
        notifier
      }),
      fetchActivity: named(
        makeFetchActivity({ chatRepository, accountPrefs }),
        ({ mentions, threads, reactions, missedCalls }, names) => ({
          mentions: mentions.map(entry => ({
            ...entry,
            message: renameMessage(entry.message, names)
          })),
          threads: threads.map(entry => ({
            ...entry,
            thread: renameThread(entry.thread, names)
          })),
          reactions: reactions.map(entry => ({
            ...entry,
            senderName: nameOf(names, entry.senderId, entry.senderName),
            message: renameMessage(entry.message, names)
          })),
          missedCalls: missedCalls.map(entry => ({
            ...entry,
            callerName: nameOf(names, entry.callerId, entry.callerName)
          }))
        })
      ),
      tellIncomingCall: makeTellIncomingCall({ notifier, notificationRules }),
      fetchDoNotDisturb: () => notificationRules.fetchDoNotDisturb(),
      saveDoNotDisturb: makeSaveDoNotDisturb({ notificationRules }),
      subscribeDoNotDisturb: (listener: (isOn: boolean) => void) =>
        notificationRules.subscribeDoNotDisturb(listener),
      /** The ring of a call reaches every device of the user (D106). */
      saveCallRingRule: () => notificationRules.saveCallRingRule(),
      saveAssistantRequestRule: () =>
        notificationRules.saveAssistantRequestRule(),
      fetchNotificationDevice: makeFetchNotificationDevice({ notifier }),
      saveNotificationDevice: makeSaveNotificationDevice({
        notifier,
        analytics
      }),
      showTestNotification: makeShowTestNotification({ notifier }),
      /** Null without a push gateway: notifications need the tab open. */
      syncWebPush: webPush
        ? makeSyncWebPush({
            ...webPush,
            notifier,
            ringsCalls: calls !== undefined && callMedia !== undefined
          })
        : null,
      fetchNotificationSettings: makeFetchNotificationSettings({
        notificationRules
      }),
      saveNotificationSettings: makeSaveNotificationSettings({
        notificationRules,
        analytics
      }),
      fetchPrivateReceipts: makeFetchPrivateReceipts({ accountPrefs }),
      savePrivateReceipts: makeSavePrivateReceipts({
        accountPrefs,
        analytics
      }),
      fetchAutoplay: makeFetchAutoplay({ accountPrefs }),
      saveAutoplay: makeSaveAutoplay({ accountPrefs, analytics }),
      fetchAutoTranslate: makeFetchAutoTranslate({ accountPrefs }),
      saveAutoTranslate: makeSaveAutoTranslate({ accountPrefs, analytics }),
      fetchComposerStyle: makeFetchComposerStyle({ accountPrefs }),
      saveComposerStyle: makeSaveComposerStyle({ accountPrefs, analytics }),
      /** When the user is told (D764); null: none. */
      fetchNotificationSchedule: () => accountPrefs.fetchNotificationSchedule(),
      saveNotificationSchedule: makeSaveNotificationSchedule({
        accountPrefs,
        analytics
      }),
      fetchPersonalizedSteps: makeFetchPersonalizedSteps({ accountPrefs }),
      savePersonalizedSteps: makeSavePersonalizedSteps({ accountPrefs })
    },
    profile: {
      trackProfileOpened: makeTrackProfileOpened({ analytics }),
      /** The status of a person (D54); null without presence (tests). */
      fetchStatus: presence ? makeFetchStatus({ presence }) : null,
      /** Online state and last activity of a person (profile panel). */
      fetchPresence: presence ? makeFetchPresence({ presence }) : null,
      /** The end of the meeting a person is in now; null without ToM and the calendar. */
      fetchBusyUntil:
        directory && calendarAvailability
          ? makeFetchBusyUntil({ directory, calendarAvailability })
          : null,
      /** Live statuses; the unsubscribe function. */
      subscribeStatuses: presence
        ? (listener: StatusListener) => presence.subscribe(listener)
        : null,
      /** The person is on screen: read again until the unshow. */
      watchPresence: presence
        ? (userId: string, options?: { priority?: boolean }) =>
            presence.subscribeShown(userId, options)
        : null,
      setStatus: presence ? makeSetStatus({ presence, analytics }) : null,
      setPreset: presence ? makeSetPreset({ presence, analytics }) : null,
      /** The presence follows Do not disturb (D652, D893); null without presence. */
      watchDoNotDisturbPresence: presence
        ? makeWatchDoNotDisturbPresence({ notificationRules, presence })
        : null,
      /** The name and picture of the user (D239); null in tests. */
      fetchOwnProfile: ownProfile ? () => ownProfile.fetchProfile() : null,
      fetchOwnProfileEditable: ownProfile
        ? () => ownProfile.fetchEditable()
        : null,
      saveOwnProfile: ownProfile
        ? makeSaveOwnProfile({ ownProfile, analytics })
        : null
    },
    settings: {
      /** Null without an analytics endpoint: nothing to consent to. */
      analyticsConsent: consentStore
        ? makeAnalyticsConsent({ analytics, consentStore })
        : null,
      /**
       * The theme and language of the common settings (D38, D67): they win over
       * the choices made on this device. Null without ToM or common settings.
       */
      fetchSharedSettings: userSettings
        ? () => userSettings.fetchSettings()
        : null,
      /** Where the user changes the common settings; null without the page. */
      commonSettingsUrl,
      /** Null without a support contact in the well-known. */
      openSupport: supportContact
        ? makeOpenSupport({ supportContact, roomManagement, analytics })
        : null
    },
    /** The bot accounts of the user (D946); null without the side service. */
    bots: botAccounts ? lazyBots({ botAccounts, analytics }) : null,
    tracking: {
      trackPage: makeTrackPage({ analytics }),
      trackUiAction: makeTrackUiAction({ analytics }),
      analytics
    }
  }
}

/** What the screens receive from the composition root, through a context. */
export type ChatApp = ReturnType<typeof createChatApp>
