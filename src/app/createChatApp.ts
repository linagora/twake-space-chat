import { InMemoryNotifier } from '@/adapters/memory/InMemoryNotifier'
import { InMemorySearchIndex } from '@/adapters/memory/InMemorySearchIndex'
import { type Analytics } from '@/application/ports/Analytics'
import { type BotProvisioning } from '@/application/ports/BotProvisioning'
import { type CallMedia } from '@/application/ports/CallMedia'
import { type Calls } from '@/application/ports/Calls'
import { type ChatRepository } from '@/application/ports/ChatRepository'
import { type ConsentStore } from '@/application/ports/ConsentStore'
import { type ContactsVisibilityStore } from '@/application/ports/ContactsVisibility'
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
import { type Verification } from '@/application/ports/Verification'
import {
  makeAnalyticsConsent,
  makeTrackPage,
  makeTrackUiAction,
  type ConsentScope
} from '@/application/useCases/analyticsConsent'
import {
  makeFetchMyBot,
  makeRecoverMyAssistant,
  makeInviteMyAssistant,
  makeAskAssistant,
  makeOpenMyAssistant,
  makeFetchMyAssistantRoomId,
  makeWatchMyAssistantKeys
} from '@/application/useCases/assistant'
import {
  makeFetchAttachmentPreview,
  makeFetchSharedContent,
  makeOpenAttachment,
  makeSendAttachment
} from '@/application/useCases/attachments'
import { makeFetchBotCommands } from '@/application/useCases/botCommands'
import { makeCallControls } from '@/application/useCases/calls'
import {
  makeFetchContactsVisibility,
  makeSetContactsVisibility
} from '@/application/useCases/contactsVisibility'
import { makeCopyMessageLink } from '@/application/useCases/copyMessageLink'
import {
  makeFetchDeviceSecurity,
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
  makeAddContact,
  makeFetchPerson,
  makeFetchSentInvitations,
  makeRemoveContact,
  makeInviteContact,
  makeSearchContacts,
  makeFetchAddressBook
} from '@/application/useCases/directory'
import { makeDiscardRoomSession } from '@/application/useCases/discardRoomSession'
import { makeFetchChannelThreads } from '@/application/useCases/fetchChannelThreads'
import { makeFetchChatView } from '@/application/useCases/fetchChatView'
import { makeFetchRoomList } from '@/application/useCases/fetchRoomList'
import { makeFetchSpaceRoomSummaries } from '@/application/useCases/fetchSpaceRoomSummaries'
import { makeSendGif } from '@/application/useCases/gifs'
import { makeLoadOlderMessages } from '@/application/useCases/loadOlderMessages'
import {
  makeMarkRoomAsRead,
  makeMarkRoomAsUnread,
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
import {
  makeFetchSyncState,
  makeLoadMoreRooms,
  makeOpenRoom
} from '@/application/useCases/navigation'
import {
  makeFetchActivity,
  makeFetchNotificationDevice,
  makeSaveNotificationDevice,
  makeWatchNotifications
} from '@/application/useCases/notifications'
import {
  makeCreatePoll,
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
  makeFetchNotificationSettings,
  makeSaveNotificationSettings,
  makeFetchPrivateReceipts,
  makeSavePrivateReceipts,
  makeSetNotificationLevel,
  makeSetRoomTag
} from '@/application/useCases/roomActions'
import {
  makeAnswerInvite,
  makeCreateRoom,
  makeSetChannelSuggestions,
  makeFetchArchive,
  makeFetchInvites,
  makeForgetRoom,
  makeFetchMembers,
  makeFetchPermissions,
  makeFetchPublicRooms,
  makeFetchSpaceChildren,
  makeInviteMember,
  makeJoinRoom,
  makeLeaveRoom,
  makeBanMember,
  makeFetchBannedMembers,
  makeRemoveMember,
  makeReportRoom,
  makeSetMemberReadOnly,
  makeUnbanMember,
  makeSetMemberRole,
  makeSaveRoomAvatar,
  makeSaveRoomSettings,
  makeStartDirectChat
} from '@/application/useCases/roomManagement'
import {
  makeSearchAllMessages,
  makeSearchMessages
} from '@/application/useCases/search'
import { makeSendMessage } from '@/application/useCases/sendMessage'
import {
  makeFetchPresence,
  makeFetchStatus,
  makeSetStatus
} from '@/application/useCases/status'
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
import { makeUnlockDevice } from '@/application/useCases/unlockDevice'
import { makeVerification } from '@/application/useCases/verification'
import { makeSyncWebPush } from '@/application/useCases/webPush'
import { type MeetFeatures } from '@/domain/twakeServices'
import { type WebPushConfig } from '@/domain/webPush'

/** The only place where the use cases get their ports. */
// eslint-disable-next-line @typescript-eslint/explicit-function-return-type -- its return type is ChatApp
export function createChatApp(deps: {
  chatRepository: ChatRepository
  roomManagement: RoomManagement
  encryption: Encryption
  verification: Verification
  analytics: Analytics
  /** Absent without a ToM server. */
  directory?: Directory
  botProvisioning?: BotProvisioning
  /** The listener of the suggestions (D74); absent without one in the well-known. */
  suggestionsUserId?: string | null
  /** Absent without a ToM server. */
  recoveryVault?: RecoveryVault
  /** Absent without ToM or without common settings (D38). */
  userSettings?: UserSettings
  /** Absent without ToM: the visibility of the e-mail and phone is not offered (D78). */
  contactsVisibility?: ContactsVisibilityStore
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
}) {
  const {
    chatRepository,
    roomManagement,
    encryption,
    verification,
    analytics,
    directory,
    botProvisioning,
    suggestionsUserId = null,
    recoveryVault,
    userSettings,
    contactsVisibility,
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
  const openMyAssistant = botProvisioning
    ? makeOpenMyAssistant({
        botProvisioning,
        roomManagement,
        encryption,
        analytics
      })
    : null
  return {
    /** Null without Twake Drive and the Twake SSO (D36): no Drive button. */
    drivePicker: drivePicker ?? null,
    /** Null without the stack of the workplace and the Twake SSO (D53). */
    scribe: scribe ?? null,
    /**
     * Null without the stack of the workplace and the Twake SSO (D65): « Send
     * an e-mail » opens Twake Mail in a tab.
     */
    mailComposer: mailComposer ?? null,
    /** Null without an analytics endpoint nor Sentry: nothing to consent to. */
    analyticsConsent: consentStore
      ? makeAnalyticsConsent({ analytics, consentStore, scope: consentScope })
      : null,
    trackPage: makeTrackPage({ analytics }),
    trackUiAction: makeTrackUiAction({ analytics }),
    /** Null without calls (tests): the screens hide the call button. */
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
    createRoom: makeCreateRoom({ ...manage, suggestionsUserId }),
    /** Null without a listener in the well-known (D74): no section. */
    channelSuggestions: suggestionsUserId
      ? {
          userId: suggestionsUserId,
          set: makeSetChannelSuggestions({ ...manage, suggestionsUserId })
        }
      : null,
    startDirectChat: makeStartDirectChat(manage),
    fetchInvites: makeFetchInvites(manage),
    answerInvite: makeAnswerInvite(manage),
    joinRoom: makeJoinRoom(manage),
    leaveRoom: makeLeaveRoom(manage),
    fetchArchive: makeFetchArchive(manage),
    forgetRoom: makeForgetRoom(manage),
    inviteMember: makeInviteMember(manage),
    removeMember: makeRemoveMember(manage),
    reportRoom: makeReportRoom(manage),
    banMember: makeBanMember(manage),
    unbanMember: makeUnbanMember(manage),
    setMemberReadOnly: makeSetMemberReadOnly(manage),
    fetchBannedMembers: makeFetchBannedMembers(manage),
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
    fetchBotCommands: makeFetchBotCommands({ chatRepository }),
    /** The assistant of the user (D27); null without ToM. */
    fetchMyBot: botProvisioning ? makeFetchMyBot({ botProvisioning }) : null,
    /** Asks for the identity of the assistant back (D27); null without ToM. */
    recoverMyAssistant: botProvisioning
      ? makeRecoverMyAssistant({ botProvisioning, analytics })
      : null,
    /** Null without ToM: no assistant to keep at the top of the list. */
    fetchMyAssistantRoomId: botProvisioning
      ? makeFetchMyAssistantRoomId({ botProvisioning, roomManagement })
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
    openMyAssistant,
    /** Sends a message to the assistant, on request only (D74). */
    askAssistant: openMyAssistant
      ? makeAskAssistant({ openMyAssistant, chatRepository, analytics })
      : null,
    /** Trusts the assistant again on new keys (D27); null without ToM. */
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
    /** Null without a push gateway: notifications need the tab open. */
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
    /** Null when the homeserver has no ToM server: the screens hide contacts. */
    searchContacts: directory
      ? makeSearchContacts({ directory, analytics })
      : null,
    /** Null without ToM: no contacts screen to fill. */
    fetchAddressBook: directory ? makeFetchAddressBook({ directory }) : null,
    fetchPerson: directory ? makeFetchPerson({ directory }) : null,
    addContact: directory ? makeAddContact({ directory, analytics }) : null,
    removeContact: directory
      ? makeRemoveContact({ directory, analytics })
      : null,
    fetchSentInvitations: directory
      ? makeFetchSentInvitations({ directory })
      : null,
    inviteContact: directory
      ? makeInviteContact({ directory, analytics })
      : null,
    searchMessages: makeSearchMessages({
      chatRepository,
      analytics,
      searchIndex
    }),
    /** Spotchat: the messages of every room this device has read. */
    searchAllMessages: makeSearchAllMessages({
      chatRepository,
      searchIndex
    }),
    openAttachment: makeOpenAttachment({ chatRepository, analytics }),
    fetchAttachmentPreview: makeFetchAttachmentPreview({ chatRepository }),
    fetchSharedContent: makeFetchSharedContent({ chatRepository }),
    fetchDeviceSecurity: makeFetchDeviceSecurity({ encryption }),
    verification: makeVerification({ verification, analytics }),
    fetchDevices: makeFetchDevices({ encryption }),
    removeDevice: makeRemoveDevice({ encryption, analytics }),
    renameDevice: makeRenameDevice({ encryption, analytics }),
    blockDevice: makeBlockDevice({ encryption, analytics }),
    /** The public key of this device, to compare it with what another client shows. */
    fetchOwnDeviceKey: () => encryption.fetchOwnDeviceKey(),
    resetIdentity: makeResetIdentity({ encryption, analytics, recoveryVault }),
    /**
     * The recovery key ToM keeps for the user (D14), to copy it; null without
     * ToM. Never keep what it returns longer than the copy.
     */
    fetchRecoveryKey: recoveryVault
      ? () => recoveryVault.fetchRecoveryKey()
      : null,
    verifyDevice: makeVerifyDevice({ encryption, analytics }),
    restoreHistory: makeRestoreHistory({ encryption, analytics }),
    setUpRecovery: makeSetUpRecovery({ encryption, analytics }),
    /** Null without a vault (no ToM server): the user enters their key. */
    unlockDevice: recoveryVault
      ? makeUnlockDevice({ encryption, recoveryVault })
      : null,
    analytics,
    /** The status of a person (D54); null without presence (tests). */
    fetchStatus: presence ? makeFetchStatus({ presence }) : null,
    /** Online state and last activity of a person (profile panel). */
    fetchPresence: presence ? makeFetchPresence({ presence }) : null,
    /** Live statuses; the unsubscribe function. */
    subscribeStatuses: presence
      ? (listener: StatusListener) => presence.subscribe(listener)
      : null,
    setStatus: presence ? makeSetStatus({ presence, analytics }) : null,
    /** Who sees the e-mail and phone of the user (D78); null without ToM. */
    fetchContactsVisibility: contactsVisibility
      ? makeFetchContactsVisibility({ contactsVisibility })
      : null,
    setContactsVisibility: contactsVisibility
      ? makeSetContactsVisibility({ contactsVisibility, analytics })
      : null,
    /** Polls (D54); null without them (tests). */
    createPoll: polls ? makeCreatePoll({ polls, analytics }) : null,
    votePoll: polls ? makeVotePoll({ polls, analytics }) : null,
    endPoll: polls ? makeEndPoll({ polls, analytics }) : null,
    /** GIFs through twake-common-proxy (D63); null without it. */
    gifs: gifs ?? null,
    sendGif: gifs ? makeSendGif({ gifs, sendAttachment, analytics }) : null,
    /** Calls the listener after any change; returns the unsubscribe function. */
    subscribe: (listener: () => void) => chatRepository.subscribe(listener)
  }
}

/** What the screens receive from the composition root, through a context. */
export type ChatApp = ReturnType<typeof createChatApp>
