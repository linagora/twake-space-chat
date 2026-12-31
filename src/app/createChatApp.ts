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
import { type LastRequests } from '@/application/ports/LastRequests'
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

// eslint-disable-next-line @typescript-eslint/explicit-function-return-type -- its return type is ChatApp
export function createChatApp(deps: {
  chatRepository: ChatRepository
  timelines: Timelines
  messageSender: MessageSender
  notificationRules: NotificationRules
  accountPrefs: AccountPrefs
  roomList: RoomList
  roomManagement: RoomManagement
  lastRequests?: LastRequests
  encryption: Encryption
  verification: Verification
  analytics: Analytics
  directory?: Directory
  remotePeople?: RemotePeople
  ownUserId?: string
  botProvisioning?: BotProvisioning
  suggestionsUserId?: string | null
  sideServiceUserId?: string | null
  recoveryVault?: RecoveryVault
  userSettings?: UserSettings
  contactsVisibility?: ContactsVisibilityStore
  assistantSuggestions?: AssistantSuggestions
  botAccounts?: BotAccounts
  assistantQuestions?: AssistantQuestions
  commonSettingsUrl?: string | null
  contactNamesCache?: ContactNamesCache
  searchIndex?: SearchIndex
  serverSearch?: ServerSearch
  notifier?: Notifier
  consentStore?: ConsentStore
  webPush?: {
    config: WebPushConfig
    subscriber: PushSubscriber
    pusher: PushPusher
  }
  calls?: Calls
  callMedia?: CallMedia
  meetingActions?: MeetingActions
  meetFeatures?: MeetFeatures | null
  meetUrl?: string | null
  supportContact?: string | null
  bansEnabled?: boolean
  quietHoursEnabled?: boolean
  drivePicker?: DrivePicker
  driveFiles?: DriveFiles
  driveSaves?: DriveSaves
  scribe?: Scribe
  assistantPanel?: AssistantPanel
  mailComposer?: MailComposer
  intentFetch?: IntentFetch
  meetingScheduler?: MeetingScheduler
  taskCreator?: TaskCreator
  taskReader?: TaskReader
  driveShareReader?: DriveShareReader
  taskEditor?: TaskEditor
  callFrame?: CallFrame
  calendarAvailability?: CalendarAvailability
  presence?: Presence
  polls?: Polls
  forum?: Forum
  scheduledMessages?: ScheduledMessages
  ownProfile?: OwnProfile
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
    lastRequests,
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
  void contactNames.read()
  const renames =
    <A extends unknown[], R>(
      run: (...args: A) => Promise<R>
    ): ((...args: A) => Promise<R>) =>
    async (...args) => {
      const result = await run(...args)
      contactNames.reset()
      void contactNames.read()
      return result
    }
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
  const searchIndex = deps.searchIndex ?? new InMemorySearchIndex()
  const openingDeps = { roomManagement, encryption }
  const openMyAssistant = botProvisioning
    ? makeOpenMyAssistant({ ...openingDeps, botProvisioning, analytics })
    : null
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
  const findMailSender = directory ? makeFindMailSender({ directory }) : null
  const requestIntent: IntentFetch = (method, path, body) =>
    intentFetch
      ? intentFetch(method, path, body)
      : Promise.reject(new Error('no_workplace'))
  return {
    meetUrl,
    bansEnabled,
    quietHoursEnabled,
    drivePicker: drivePicker ?? null,
    driveFiles: driveFiles ?? null,
    scribe: scribe ? makeGuardedScribe(scribe, roomList) : null,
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
    mailComposer: mailComposer ?? null,
    startIntentService: async () => {
      const { startIntentService } = await import('./startIntentService')
      return startIntentService(
        requestIntent,
        async email => (await findMailSender?.(email))?.userId ?? null
      )
    },
    meetingScheduler: meetingScheduler ?? null,
    taskCreator: taskCreator ?? null,
    taskReader: taskReader ?? null,
    taskEditor: taskEditor ?? null,
    driveShareReader: driveShareReader ?? null,
    callFrame: callFrame ?? null,
    gifs: gifs ?? null,
    subscribe: (listener: (changes: readonly Change[]) => void) =>
      chatRepository.subscribe(listener),
    rooms: {
      createRoom: makeCreateRoom({ ...manage, suggestionsUserId }),
      finishNewRoom: makeFinishNewRoom(manage),
      moveToSpace: makeMoveToSpace(manage),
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
      leaveRoom: makeLeaveRoom({ ...manage, lastRequests }),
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
      shareMail: makeShareMail({
        messageSender,
        startDirectChat: makeStartDirectChat(manage),
        analytics
      }),
      editMessage: makeEditMessage({ messageSender, analytics }),
      deleteMessage: makeDeleteMessage({
        messageSender,
        lastRequests,
        analytics
      }),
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
      searchAllMessages: named(
        makeSearchAllMessages({
          timelines,
          accountPrefs,
          searchIndex,
          analytics,
          roomList,
          serverSearch: deps.serverSearch
        }),
        (result, names) => ({
          ...result,
          messages: renameHits(result.messages, names)
        })
      ),
      createPoll: polls ? makeCreatePoll({ polls, analytics }) : null,
      votePoll: polls ? makeVotePoll({ polls, analytics }) : null,
      endPoll: polls ? makeEndPoll({ polls, analytics }) : null,
      editPoll: polls ? makeEditPoll({ polls, analytics }) : null,
      ...makeDriveSaves({ driveSaves }),
      sendGif: gifs ? makeSendGif({ gifs, sendAttachment, analytics }) : null
    },
    meetings: makeRoomMeetings({ chatRepository, analytics }),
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
      fetchContactNames: contactNames.read,
      searchContacts: directory
        ? makeSearchContacts({ directory, analytics })
        : null,
      fetchAddressBook: directory ? makeFetchAddressBook({ directory }) : null,
      findMailSender,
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
      fetchContactsVisibility: contactsVisibility
        ? makeFetchContactsVisibility({ contactsVisibility })
        : null,
      setContactsVisibility: contactsVisibility
        ? makeSetContactsVisibility({ contactsVisibility, analytics })
        : null
    },
    assistant: {
      fetchMyBot: botProvisioning ? makeFetchMyBot({ botProvisioning }) : null,
      fetchMyBotAgain: botProvisioning
        ? makeFetchMyBotAgain({ botProvisioning })
        : null,
      recoverMyAssistant: botProvisioning
        ? makeRecoverMyAssistant({ botProvisioning, analytics })
        : null,
      fetchMyAssistantRoomId: botProvisioning
        ? makeFetchMyAssistantRoomId({ botProvisioning, roomManagement })
        : null,
      openMyAssistant,
      activateMyAssistant:
        botProvisioning && openQuietly
          ? makeActivateMyAssistant({
              botProvisioning,
              openMyAssistant: openQuietly,
              analytics
            })
          : null,
      askAssistant: openQuietly
        ? makeAskAssistant({
            openMyAssistant: openQuietly,
            timelines,
            messageSender,
            analytics
          })
        : null,
      watchMyAssistantKeys: botProvisioning
        ? makeWatchMyAssistantKeys({ botProvisioning, encryption })
        : null,
      inviteMyAssistant: botProvisioning
        ? makeInviteMyAssistant({ botProvisioning, roomManagement, analytics })
        : null,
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
      watchQuestions:
        botProvisioning && assistantQuestions
          ? makeWatchQuestions({
              botProvisioning,
              roomManagement,
              chatRepository,
              assistantQuestions
            })
          : null,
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
      watchNewDevices: makeWatchNewDevices({ encryption }),
      answerNewDevices: makeAnswerNewDevices({ analytics }),
      fetchOwnDeviceKey: () => encryption.fetchOwnDeviceKey(),
      resetIdentity: makeResetIdentity({
        encryption,
        analytics,
        recoveryVault
      }),
      fetchRecoveryKey: recoveryVault
        ? () => recoveryVault.fetchRecoveryKey()
        : null,
      checkKeptKey: recoveryVault
        ? makeCheckKeptKey({ encryption, recoveryVault })
        : null,
      verifyDevice: makeVerifyDevice({ encryption, analytics }),
      restoreHistory: makeRestoreHistory({ encryption, analytics }),
      setUpRecovery: makeSetUpRecovery({ encryption, analytics }),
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
      saveCallRingRule: () => notificationRules.saveCallRingRule(),
      saveAssistantRequestRule: () =>
        notificationRules.saveAssistantRequestRule(),
      fetchNotificationDevice: makeFetchNotificationDevice({ notifier }),
      saveNotificationDevice: makeSaveNotificationDevice({
        notifier,
        analytics
      }),
      showTestNotification: makeShowTestNotification({ notifier }),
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
      fetchStatus: presence ? makeFetchStatus({ presence }) : null,
      fetchPresence: presence ? makeFetchPresence({ presence }) : null,
      fetchBusyUntil:
        directory && calendarAvailability
          ? makeFetchBusyUntil({ directory, calendarAvailability })
          : null,
      subscribeStatuses: presence
        ? (listener: StatusListener) => presence.subscribe(listener)
        : null,
      watchPresence: presence
        ? (userId: string, options?: { priority?: boolean }) =>
            presence.subscribeShown(userId, options)
        : null,
      setStatus: presence ? makeSetStatus({ presence, analytics }) : null,
      setPreset: presence ? makeSetPreset({ presence, analytics }) : null,
      watchDoNotDisturbPresence: presence
        ? makeWatchDoNotDisturbPresence({ notificationRules, presence })
        : null,
      fetchOwnProfile: ownProfile ? () => ownProfile.fetchProfile() : null,
      fetchOwnProfileEditable: ownProfile
        ? () => ownProfile.fetchEditable()
        : null,
      saveOwnProfile: ownProfile
        ? makeSaveOwnProfile({ ownProfile, analytics })
        : null
    },
    settings: {
      analyticsConsent: consentStore
        ? makeAnalyticsConsent({ analytics, consentStore })
        : null,
      fetchSharedSettings: userSettings
        ? () => userSettings.fetchSettings()
        : null,
      commonSettingsUrl,
      openSupport: supportContact
        ? makeOpenSupport({ supportContact, roomManagement, analytics })
        : null
    },
    bots: botAccounts
      ? lazyBots({ botAccounts, accountPrefs, analytics })
      : null,
    tracking: {
      trackPage: makeTrackPage({ analytics }),
      trackUiAction: makeTrackUiAction({ analytics }),
      analytics
    }
  }
}

export type ChatApp = ReturnType<typeof createChatApp>
