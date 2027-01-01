import {
  queryOptions,
  replaceEqualDeep,
  type Query,
  type QueryClient
} from '@tanstack/react-query'

import { type ChatApp } from '@/app/createChatApp'
import { type Change } from '@/application/ports/ChatRepository'
import { type RoomListEntry } from '@/application/ports/RoomListCache'
import { type CallView } from '@/application/useCases/calls'
import { type ChatView } from '@/application/useCases/fetchChatView'
import { type Contact } from '@/domain/contact'
import { computeSpaceBadges } from '@/domain/spaceBadges'

export const chatKeys = {
  rooms: (accountKey: string) => ['rooms', accountKey] as const,
  invites: (accountKey: string) => ['invites', accountKey] as const,
  chatView: (accountKey: string, roomId: string, anchorEventId?: string) =>
    anchorEventId
      ? (['chat-view', accountKey, roomId, anchorEventId] as const)
      : (['chat-view', accountKey, roomId] as const),
  chatViewAll: (accountKey: string) => ['chat-view', accountKey] as const,
  shared: (accountKey: string, roomId: string) =>
    ['shared', accountKey, roomId] as const,
  roomListProgress: (accountKey: string) =>
    ['roomListProgress', accountKey] as const,
  security: (accountKey: string) => ['security', accountKey] as const,
  sync: (accountKey: string) => ['sync', accountKey] as const,
  spaceBadges: (accountKey: string) => ['space-badges', accountKey] as const,
  threads: (accountKey: string, roomId: string) =>
    ['threads', accountKey, roomId] as const,
  permissions: (accountKey: string, roomId: string) =>
    ['permissions', accountKey, roomId] as const,
  roomAccess: (accountKey: string, roomId: string) =>
    ['room-access', accountKey, roomId] as const,
  conversationOf: (accountKey: string, roomId: string) =>
    ['conversation-of', accountKey, roomId] as const,
  members: (accountKey: string, roomId: string) =>
    ['members', accountKey, roomId] as const,
  banned: (accountKey: string, roomId: string) =>
    ['members', accountKey, roomId, 'banned'] as const,
  membersStrict: (accountKey: string, roomId: string) =>
    ['members', accountKey, roomId, 'strict'] as const,
  membersKnown: (accountKey: string, roomId: string) =>
    ['members', accountKey, roomId, 'known'] as const,
  meetingAttendees: (accountKey: string, roomId: string, userId: string) =>
    ['meeting-attendees', accountKey, roomId, userId] as const,
  person: (accountKey: string, userId: string) =>
    ['person', accountKey, userId] as const,
  ownProfile: (accountKey: string) => ['ownProfile', accountKey] as const,
  mailSender: (accountKey: string, email: string) =>
    ['mail-sender', accountKey, email] as const,
  intentService: (accountKey: string) =>
    ['intent-service', accountKey] as const,
  directChatIntent: (accountKey: string, userId: string | null) =>
    ['direct-chat-intent', accountKey, userId] as const,
  ownProfileEditable: (accountKey: string) =>
    ['ownProfileEditable', accountKey] as const,
  pins: (accountKey: string, roomId: string) =>
    ['pins', accountKey, roomId] as const,
  roomMeetings: (accountKey: string, roomId: string) =>
    ['room-meetings', accountKey, roomId] as const,
  contactsVisibility: (accountKey: string) =>
    ['contactsVisibility', accountKey] as const,
  dismissedQuestions: (accountKey: string) =>
    ['dismissedQuestions', accountKey] as const,
  questionPopups: (accountKey: string) =>
    ['questionPopups', accountKey] as const,
  assistantSuggestions: (accountKey: string) =>
    ['assistantSuggestions', accountKey] as const,
  bots: (accountKey: string) => ['bots', accountKey] as const,
  botScopes: (accountKey: string) => ['botScopes', accountKey] as const,
  archive: (accountKey: string) => ['archive', accountKey] as const,
  folders: (accountKey: string) => ['folders', accountKey] as const,
  saved: (accountKey: string) => ['saved', accountKey] as const,
  driveSaves: (accountKey: string, roomId: string) =>
    ['drive-saves', accountKey, roomId] as const,
  ignoredUsers: (accountKey: string) => ['ignoredUsers', accountKey] as const,
  calls: (accountKey: string) => ['call', accountKey] as const,
  call: (accountKey: string, roomId: string) =>
    ['call', accountKey, 'room', roomId] as const,
  incomingCalls: (accountKey: string, isSynced: boolean) =>
    ['call', accountKey, 'incoming', isSynced] as const,
  userTrust: (accountKey: string, userId: string) =>
    ['user-trust', accountKey, userId] as const,
  deviceVerified: (accountKey: string, userId: string, deviceId: string) =>
    ['user-trust', accountKey, userId, deviceId] as const,
  notificationSettings: (accountKey: string) =>
    ['notificationSettings', accountKey] as const,
  webPush: (accountKey: string) => ['webPush', accountKey] as const,
  spaceChildren: (accountKey: string, spaceId: string) =>
    ['spaceChildren', accountKey, spaceId] as const,
  status: (accountKey: string, userId: string | null) =>
    ['status', accountKey, userId] as const,
  presence: (accountKey: string, userId: string | null) =>
    ['presence', accountKey, userId] as const,
  busy: (accountKey: string, userId: string | null) =>
    ['busy', accountKey, userId] as const,
  thread: (accountKey: string, roomId: string, threadId: string) =>
    ['thread', accountKey, roomId, threadId] as const,
  threadResolution: (accountKey: string, roomId: string, threadId: string) =>
    ['thread-resolution', accountKey, roomId, threadId] as const,
  timelineUnread: (accountKey: string, roomId: string) =>
    ['timeline-unread', accountKey, roomId] as const,
  unreadThreads: (accountKey: string) =>
    ['unread-threads', accountKey] as const,
  unreadMentions: (accountKey: string, roomId: string) =>
    ['unread-mentions', accountKey, roomId] as const,
  threadFollow: (accountKey: string, roomId: string, threadId: string) =>
    ['thread-follow', accountKey, roomId, threadId] as const,
  roomNotificationPrefs: (accountKey: string, roomId: string) =>
    ['room-notification-prefs', accountKey, roomId] as const,
  contactsAll: (accountKey: string) => ['contacts', accountKey] as const,
  contacts: (accountKey: string, text: string) =>
    ['contacts', accountKey, text] as const,
  roomListMessages: (accountKey: string, term: string) =>
    ['roomListMessages', accountKey, term] as const,
  publicRooms: (accountKey: string, term: string) =>
    ['publicRooms', accountKey, term] as const,
  allPublicRooms: (accountKey: string) =>
    ['allPublicRooms', accountKey] as const,
  roomPreview: (accountKey: string, roomId: string, via: readonly string[]) =>
    ['roomPreview', accountKey, roomId, ...via] as const,
  spotchatMessages: (accountKey: string, term: string) =>
    ['spotchatMessages', accountKey, term] as const,
  autoplay: (accountKey: string) => ['autoplay', accountKey] as const,
  autoTranslate: (accountKey: string) => ['autoTranslate', accountKey] as const,
  composerStyle: (accountKey: string) => ['composerStyle', accountKey] as const,
  notificationSchedule: (accountKey: string) =>
    ['notificationSchedule', accountKey] as const,
  personalizedSteps: (accountKey: string) =>
    ['personalizedSteps', accountKey] as const,
  doNotDisturb: (accountKey: string) => ['doNotDisturb', accountKey] as const,
  typing: (accountKey: string, roomId: string) =>
    ['typing', accountKey, roomId] as const,
  messageReaders: (accountKey: string, roomId: string, messageId: string) =>
    ['messageReaders', accountKey, roomId, messageId] as const,
  messageVersions: (accountKey: string, roomId: string, messageId: string) =>
    ['messageVersions', accountKey, roomId, messageId] as const,
  identityWarnings: (accountKey: string, roomId: string) =>
    ['identityWarnings', accountKey, roomId] as const,
  linkPreview: (accountKey: string, roomId: string, href: string) =>
    ['link-preview', accountKey, roomId, href] as const,
  task: (accountKey: string, boardId: string, key: string) =>
    ['task', accountKey, boardId, key] as const,
  driveShare: (accountKey: string, stackUrl: string, sharecode: string) =>
    ['drive-share', accountKey, stackUrl, sharecode] as const,
  taskOptions: (accountKey: string, boardId: string) =>
    ['task-options', accountKey, boardId] as const,
  linkedMessage: (accountKey: string, roomId: string, eventId: string) =>
    ['linked-message', accountKey, roomId, eventId] as const,
  botCommands: (accountKey: string, roomId: string) =>
    ['botCommands', accountKey, roomId] as const,
  activity: (accountKey: string) => ['activity', accountKey] as const,
  followRequests: (accountKey: string, roomId: string) =>
    ['followRequests', accountKey, roomId] as const,
  pageStyle: (accountKey: string, roomId: string) =>
    ['pageStyle', accountKey, roomId] as const,
  sharedSettings: (accountKey: string) =>
    ['sharedSettings', accountKey] as const,
  canSchedule: (accountKey: string) => ['canSchedule', accountKey] as const,
  scheduled: (accountKey: string, roomId: string) =>
    ['scheduled', accountKey, roomId] as const,
  gifsPlaceholder: (accountKey: string) =>
    ['gifsPlaceholder', accountKey] as const,
  gifs: (accountKey: string, search: string) =>
    ['gifs', accountKey, search] as const,
  devices: (accountKey: string) => ['devices', accountKey] as const,
  privateReceipts: (accountKey: string) =>
    ['privateReceipts', accountKey] as const,
  recoveryKeyKept: (accountKey: string) =>
    ['recovery-key-kept', accountKey] as const,
  recoveryKeyMatch: (accountKey: string) =>
    ['recovery-key-kept', accountKey, 'match'] as const,
  ownDeviceKey: (accountKey: string) => ['own-device-key', accountKey] as const,
  analyticsConsent: (accountKey: string, syncState: unknown) =>
    ['analytics-consent', accountKey, syncState] as const,
  myBot: (accountKey: string) => ['myBot', accountKey] as const,
  assistantRoom: (accountKey: string) => ['assistantRoom', accountKey] as const,
  addressBook: (accountKey: string) => ['addressBook', accountKey] as const,
  sentInvitations: (accountKey: string) =>
    ['sentInvitations', accountKey] as const,
  contactNames: (accountKey: string) => ['contactNames', accountKey] as const,
  mediaAll: (accountKey: string) => ['media', accountKey] as const,
  mediaOrigin: (accountKey: string) => ['mediaOrigin', accountKey] as const,
  mediaUrl: (
    accountKey: string,
    mxcUrl: string | null,
    size: unknown,
    method: unknown
  ) => ['media', accountKey, mxcUrl, size, method] as const,
  keptThumbnail: (accountKey: string, url: string | null) =>
    ['media', accountKey, 'kept', url] as const,
  mediaPdf: (accountKey: string, roomId: string, messageId: string) =>
    ['media', accountKey, 'pdf', roomId, messageId] as const,
  mediaAttachment: (
    accountKey: string,
    roomId: string,
    messageId: string,
    thumbnail = false
  ) =>
    thumbnail
      ? ([
          'media',
          accountKey,
          'attachment',
          roomId,
          messageId,
          'thumbnail'
        ] as const)
      : (['media', accountKey, 'attachment', roomId, messageId] as const),
  mediaAttachmentStream: (
    accountKey: string,
    roomId: string,
    messageId: string,
    isOff: boolean
  ) => ['media', accountKey, 'attachment', roomId, messageId, isOff] as const,
  preCallDevices: () => ['pre-call-devices'] as const
}

export const MEDIA_GC_MS = 5 * 60 * 1000

type ChatKeys = typeof chatKeys
export type KeyHead = {
  [K in keyof ChatKeys]: ReturnType<ChatKeys[K]>[0]
}[keyof ChatKeys]

export const FOLLOWS_SYNC: Record<KeyHead, boolean> = {
  rooms: true,
  invites: true,
  'chat-view': true,
  roomListProgress: true,
  shared: true,
  security: true,
  sync: true,
  'space-badges': true,
  threads: true,
  permissions: true,
  'room-access': false,
  'pre-call-devices': false,
  'conversation-of': false,
  members: true,
  'meeting-attendees': false,
  person: false,
  ownProfile: true,
  ownProfileEditable: false,
  'mail-sender': false,
  'intent-service': false,
  'direct-chat-intent': false,
  pins: true,
  'room-meetings': true,
  contactsVisibility: true,
  dismissedQuestions: true,
  questionPopups: true,
  assistantSuggestions: true,
  bots: false,
  botScopes: true,
  archive: true,
  folders: true,
  saved: true,
  'drive-saves': false,
  ignoredUsers: true,
  call: true,
  'user-trust': true,
  notificationSettings: true,
  webPush: true,
  spaceChildren: false,
  status: false,
  presence: false,
  busy: false,
  thread: true,
  'thread-resolution': true,
  'thread-follow': true,
  'room-notification-prefs': true,
  'timeline-unread': true,
  'unread-threads': true,
  'unread-mentions': true,
  contacts: false,
  roomListMessages: true,
  publicRooms: true,
  roomPreview: false,
  allPublicRooms: true,
  spotchatMessages: true,
  autoplay: true,
  autoTranslate: true,
  composerStyle: true,
  notificationSchedule: true,
  personalizedSteps: true,
  doNotDisturb: false,
  typing: true,
  messageReaders: true,
  messageVersions: true,
  identityWarnings: true,
  'link-preview': false,
  task: false,
  'drive-share': false,
  'task-options': false,
  'linked-message': false,
  botCommands: true,
  activity: true,
  followRequests: true,
  pageStyle: true,
  sharedSettings: false,
  canSchedule: false,
  scheduled: false,
  gifsPlaceholder: true,
  gifs: true,
  devices: true,
  privateReceipts: true,
  'recovery-key-kept': true,
  'own-device-key': true,
  'analytics-consent': true,
  myBot: false,
  assistantRoom: true,
  addressBook: false,
  sentInvitations: false,
  contactNames: true,
  media: false,
  mediaOrigin: false
}

export function refreshAccount(
  queryClient: QueryClient,
  accountKey: string
): Promise<void> {
  return queryClient.invalidateQueries({
    predicate: query =>
      query.queryKey[1] === accountKey &&
      (FOLLOWS_SYNC as Partial<Record<string, boolean>>)[
        String(query.queryKey[0])
      ] === true
  })
}

const ROOM_SCOPED: ReadonlySet<string> = new Set([
  'chat-view',
  'shared',
  'threads',
  'permissions',
  'members',
  'pins',
  'room-meetings',
  'thread',
  'thread-resolution',
  'thread-follow',
  'timeline-unread',
  'unread-mentions',
  'messageReaders',
  'messageVersions',
  'identityWarnings',
  'botCommands',
  'followRequests',
  'pageStyle',
  'typing'
])
const LIST_LEVEL: ReadonlySet<string> = new Set([
  'rooms',
  'invites',
  'roomListProgress',
  'space-badges',
  'activity',
  'roomListMessages',
  'spotchatMessages',
  'sync'
])
const MOVES_OTHERS: ReadonlySet<Change['kind']> = new Set([
  'account',
  'crypto',
  'all'
])

function movesRoom(queryKey: readonly unknown[], change: Change): boolean {
  const { kind, roomId } = change
  if (kind === 'sync' || (kind === 'account' && roomId === undefined))
    return false
  return roomId === undefined || queryKey[2] === roomId
}

function isAffectedBy(queryKey: readonly unknown[], change: Change): boolean {
  const { kind, roomId } = change
  if (kind === 'all') return true
  const head = String(queryKey[0])
  if (roomId === undefined && !['account', 'crypto', 'sync'].includes(kind))
    return true
  if (kind === 'typing') return head === 'typing' && queryKey[2] === roomId
  if (head === 'unread-threads') return kind !== 'sync'
  if (LIST_LEVEL.has(head)) return true
  if (ROOM_SCOPED.has(head)) return movesRoom(queryKey, change)
  return MOVES_OTHERS.has(kind)
}

const firstReadsToRepeat = new WeakSet<Query>()

function repeatFirstReads(
  queryClient: QueryClient,
  predicate: (query: Query) => boolean
): void {
  const firstReads = queryClient
    .getQueryCache()
    .findAll({ predicate, fetchStatus: 'fetching' })
    .filter(
      query =>
        query.options.networkMode === LOCAL_READ &&
        query.state.data === undefined &&
        !firstReadsToRepeat.has(query)
    )
  for (const query of firstReads) {
    firstReadsToRepeat.add(query)
    const again = (): void => {
      firstReadsToRepeat.delete(query)
      void queryClient.invalidateQueries({ predicate: each => each === query })
    }
    void query.promise?.then(again, again)
  }
}

export function refreshChanges(
  queryClient: QueryClient,
  accountKey: string,
  changes: readonly Change[],
  isFirstSync = false
): Promise<void> {
  const predicate = (query: { queryKey: readonly unknown[] }): boolean =>
    query.queryKey[1] === accountKey &&
    (FOLLOWS_SYNC as Partial<Record<string, boolean>>)[
      String(query.queryKey[0])
    ] === true &&
    changes.some(change => isAffectedBy(query.queryKey, change))
  if (isFirstSync)
    void queryClient.cancelQueries({
      queryKey: chatKeys.rooms(accountKey),
      exact: true,
      fetchStatus: 'fetching'
    })
  repeatFirstReads(queryClient, predicate)
  return queryClient.invalidateQueries({ predicate })
}

export const LOCAL_READ = 'always'

export const timelineUnreadQuery = (
  app: { rooms: Pick<ChatApp['rooms'], 'fetchTimelineUnread'> },
  accountKey: string,
  roomId: string
) =>
  queryOptions({
    queryKey: chatKeys.timelineUnread(accountKey, roomId),
    queryFn: () => app.rooms.fetchTimelineUnread(roomId),
    networkMode: LOCAL_READ,
    gcTime: 0
  })

export const unreadMentionsQuery = (
  app: ChatApp,
  accountKey: string,
  roomId: string
) =>
  queryOptions({
    queryKey: chatKeys.unreadMentions(accountKey, roomId),
    queryFn: () => app.rooms.fetchUnreadMentions(roomId),
    networkMode: LOCAL_READ,
    gcTime: 0
  })

export const roomNotificationPrefsQuery = (
  app: ChatApp,
  accountKey: string,
  roomId: string
) =>
  queryOptions({
    queryKey: chatKeys.roomNotificationPrefs(accountKey, roomId),
    queryFn: () => app.rooms.fetchRoomNotificationPrefs(roomId),
    networkMode: LOCAL_READ
  })

export const meetingAttendeesQuery = (
  app: ChatApp,
  queryClient: QueryClient,
  accountKey: string,
  roomId: string,
  userId: string
) => {
  const readAddressBook = () =>
    readAddressBookOnce(app, queryClient, accountKey)
  return queryOptions({
    queryKey: chatKeys.meetingAttendees(accountKey, roomId, userId),
    queryFn: async () => {
      const nobody = { emails: [], missingCount: 0, isBookUnreadable: false }
      const book = await readAddressBook().catch(() => null)
      if (book === null) return { ...nobody, isBookUnreadable: true }
      try {
        const attendees = await app.members.fetchMeetingAttendees(
          roomId,
          userId,
          book
        )
        return { ...attendees, isBookUnreadable: false }
      } catch {
        return nobody
      }
    },
    staleTime: Infinity,
    gcTime: 0
  })
}

export const unreadThreadsQuery = (app: ChatApp, accountKey: string) =>
  queryOptions({
    queryKey: chatKeys.unreadThreads(accountKey),
    queryFn: () => app.threads.fetchUnreadThreads(),
    networkMode: LOCAL_READ,
    gcTime: 0
  })

export const roomListQuery = (app: ChatApp, accountKey: string) =>
  queryOptions({
    queryKey: chatKeys.rooms(accountKey),
    queryFn: () => app.rooms.fetchRoomList(),
    networkMode: LOCAL_READ,
    structuralSharing: keepUnchangedRooms
  })

export const invitesQuery = (app: ChatApp, accountKey: string) =>
  queryOptions({
    queryKey: chatKeys.invites(accountKey),
    queryFn: () => app.rooms.fetchInvites(),
    networkMode: LOCAL_READ
  })

function keepUnchangedRooms(previous: unknown, next: unknown): unknown {
  // react-query also runs it on what the `select` of each observer returns.
  if (!Array.isArray(previous) || !Array.isArray(next))
    return replaceEqualDeep(previous, next)
  const before = previous as readonly RoomListEntry[]
  const after = next as readonly RoomListEntry[]
  const known = new Map(before.map(entry => [entry.room.id, entry]))
  const entries = after.map(entry => {
    const old = known.get(entry.room.id)
    return old ? replaceEqualDeep(old, entry) : entry
  })
  const isSame =
    entries.length === before.length &&
    entries.every((entry, index) => entry === before[index])
  return isSame ? before : entries
}

const MAX_BADGES = 1_000
const MAX_COUNT = 1_000_000

export const spaceBadgesQuery = (app: ChatApp, accountKey: string) =>
  queryOptions({
    queryKey: chatKeys.spaceBadges(accountKey),
    queryFn: async () => {
      if ((await app.rooms.fetchSyncState()) !== 'ready') return null
      return computeSpaceBadges(await app.rooms.fetchRoomList())
        .filter(({ count }) => count > 0)
        .slice(0, MAX_BADGES)
        .map(({ spaceId, count }) => ({
          resourceId: spaceId,
          count: Math.min(count, MAX_COUNT)
        }))
    }
  })

export const roomPreviewQuery = (
  app: ChatApp,
  accountKey: string,
  roomId: string,
  via: readonly string[]
) =>
  queryOptions({
    queryKey: chatKeys.roomPreview(accountKey, roomId, via),
    queryFn: () => app.rooms.fetchRoomPreview(roomId, via)
  })

export const chatViewQuery = (
  app: ChatApp,
  accountKey: string,
  roomId: string,
  anchorEventId?: string
) =>
  queryOptions({
    queryKey: chatKeys.chatView(accountKey, roomId, anchorEventId),
    queryFn: () => app.messages.fetchChatView(roomId, anchorEventId),
    networkMode: LOCAL_READ,
    structuralSharing: keepUnchangedMessages
  })

export function keepUnchangedMessages(
  previous: unknown,
  next: unknown
): unknown {
  const before = previous as ChatView | null | undefined
  const after = next as ChatView | null | undefined
  if (!before || !after) return next
  const known = new Map(before.messages.map(message => [message.id, message]))
  const messages = after.messages.map(message => {
    const old = known.get(message.id)
    return old ? replaceEqualDeep(old, message) : message
  })
  const sameMessages =
    messages.length === before.messages.length &&
    messages.every((message, index) => message === before.messages[index])
  const info = replaceEqualDeep(before.info, after.info)
  if (
    sameMessages &&
    info === before.info &&
    after.hasOlderMessages === before.hasOlderMessages &&
    after.deletedBefore === before.deletedBefore
  ) {
    return before
  }
  return {
    ...after,
    info,
    messages: sameMessages ? before.messages : messages
  }
}

export const sharedContentQuery = (
  app: ChatApp,
  accountKey: string,
  roomId: string
) =>
  queryOptions({
    queryKey: chatKeys.shared(accountKey, roomId),
    queryFn: () => app.attachments.fetchSharedContent(roomId)
  })

export const deviceSecurityQuery = (app: ChatApp, accountKey: string) =>
  queryOptions({
    queryKey: chatKeys.security(accountKey),
    queryFn: () => app.encryption.fetchDeviceSecurity()
  })

export const roomListProgressQuery = (app: ChatApp, accountKey: string) =>
  queryOptions({
    queryKey: chatKeys.roomListProgress(accountKey),
    queryFn: () => app.rooms.fetchRoomListProgress(),
    networkMode: LOCAL_READ
  })

export const syncStateQuery = (app: ChatApp, accountKey: string) =>
  queryOptions({
    queryKey: chatKeys.sync(accountKey),
    queryFn: () => app.rooms.fetchSyncState()
  })

export const permissionsQuery = (
  app: ChatApp,
  accountKey: string,
  roomId: string
) =>
  queryOptions({
    queryKey: chatKeys.permissions(accountKey, roomId),
    queryFn: () => app.rooms.fetchPermissions(roomId)
  })

export const roomAccessQuery = (
  app: ChatApp,
  accountKey: string,
  roomId: string
) =>
  queryOptions({
    queryKey: chatKeys.roomAccess(accountKey, roomId),
    queryFn: () => app.rooms.fetchRoomAccess(roomId)
  })

export const conversationOfQuery = (
  app: ChatApp,
  accountKey: string,
  roomId: string
) =>
  queryOptions({
    queryKey: chatKeys.conversationOf(accountKey, roomId),
    queryFn: () => app.rooms.fetchConversationOf(roomId)
  })

export const actionLevelsQuery = (
  app: ChatApp,
  accountKey: string,
  roomId: string
) =>
  queryOptions({
    queryKey: [...chatKeys.permissions(accountKey, roomId), 'actions'],
    queryFn: () => app.rooms.fetchActionLevels(roomId)
  })

export const callQuery = (app: ChatApp, accountKey: string, roomId: string) =>
  queryOptions({
    queryKey: chatKeys.call(accountKey, roomId),
    enabled: app.calls.callControls !== null,
    queryFn: (): Promise<CallView> | CallView =>
      app.calls.callControls?.fetchCall(roomId) ?? {
        members: [],
        peopleCount: 0,
        isJoined: false
      }
  })

export const contactNamesQuery = (app: ChatApp, accountKey: string) =>
  queryOptions({
    queryKey: chatKeys.contactNames(accountKey),
    queryFn: () => app.contacts.fetchContactNames(),
    structuralSharing: keepSameMap
  })

// react-query compares no Map: each read would be new to every bubble.
function keepSameMap(previous: unknown, next: unknown): unknown {
  if (!(previous instanceof Map) || !(next instanceof Map)) return next
  const before: ReadonlyMap<unknown, unknown> = previous
  const after: ReadonlyMap<unknown, unknown> = next
  const isSame =
    before.size === after.size &&
    [...after].every(([key, value]) => before.get(key) === value)
  return isSame ? before : after
}

export const membersQuery = (
  app: ChatApp,
  accountKey: string,
  roomId: string
) =>
  queryOptions({
    queryKey: chatKeys.members(accountKey, roomId),
    queryFn: () => app.members.fetchMembers(roomId)
  })

export const knownMembersQuery = (
  app: ChatApp,
  accountKey: string,
  roomId: string
) =>
  queryOptions({
    queryKey: chatKeys.membersKnown(accountKey, roomId),
    queryFn: () => app.members.fetchMembers(roomId, { knownOnly: true })
  })

export const strictMembersQuery = (
  app: ChatApp,
  accountKey: string,
  roomId: string
) =>
  queryOptions({
    queryKey: chatKeys.membersStrict(accountKey, roomId),
    queryFn: () => app.members.fetchMembers(roomId, { strict: true })
  })

export const archiveQuery = (app: ChatApp, accountKey: string) =>
  queryOptions({
    queryKey: chatKeys.archive(accountKey),
    queryFn: () => app.rooms.fetchArchive()
  })

export const archivePollOf =
  (roomId: string) =>
  (query: {
    state: { dataUpdateCount: number; data?: readonly { roomId: string }[] }
  }): number | false =>
    query.state.dataUpdateCount >= 10 ||
    query.state.data?.some(entry => entry.roomId === roomId)
      ? false
      : 1000

export const bannedQuery = (app: ChatApp, accountKey: string, roomId: string) =>
  queryOptions({
    queryKey: chatKeys.banned(accountKey, roomId),
    queryFn: () => app.members.fetchBannedMembers(roomId)
  })

export const readAddressBookOnce = (
  app: ChatApp,
  queryClient: QueryClient,
  accountKey: string
): Promise<readonly Contact[]> =>
  queryClient.query({
    ...addressBookQuery(app, accountKey),
    staleTime: 'static'
  })

export const TYPING_SETTLE_MS = 250

const restFor = (ms: number, signal: AbortSignal): Promise<void> =>
  new Promise((resolve, reject) => {
    const timer = setTimeout(resolve, ms)
    signal.addEventListener(
      'abort',
      () => {
        clearTimeout(timer)
        reject(signal.reason as Error)
      },
      { once: true }
    )
  })

export const contactSearchQuery = (
  app: ChatApp,
  accountKey: string,
  text: string
) =>
  queryOptions({
    queryKey: chatKeys.contacts(accountKey, text),
    enabled: app.contacts.searchContacts !== null && text.length >= 2,
    queryFn: async ({ signal }) => {
      await restFor(TYPING_SETTLE_MS, signal)
      return app.contacts.searchContacts?.(text, 'keyboard', signal) ?? []
    }
  })

export const addressBookQuery = (app: ChatApp, accountKey: string) =>
  queryOptions({
    queryKey: chatKeys.addressBook(accountKey),
    enabled: app.contacts.fetchAddressBook !== null,
    queryFn: () => app.contacts.fetchAddressBook?.() ?? Promise.resolve([])
  })

export const sentInvitationsQuery = (app: ChatApp, accountKey: string) =>
  queryOptions({
    queryKey: chatKeys.sentInvitations(accountKey),
    enabled: app.contacts.fetchSentInvitations !== null,
    queryFn: () => app.contacts.fetchSentInvitations?.() ?? Promise.resolve([])
  })

export const personQuery = (app: ChatApp, accountKey: string, userId: string) =>
  queryOptions({
    queryKey: chatKeys.person(accountKey, userId),
    enabled: app.contacts.fetchPerson !== null,
    staleTime: Infinity,
    queryFn: () => app.contacts.fetchPerson?.(userId) ?? null
  })

export const ownProfileQuery = (app: ChatApp, accountKey: string) =>
  queryOptions({
    queryKey: chatKeys.ownProfile(accountKey),
    enabled: app.profile.fetchOwnProfile !== null,
    staleTime: Infinity,
    queryFn: () => app.profile.fetchOwnProfile?.() ?? null
  })

export const ownProfileEditableQuery = (app: ChatApp, accountKey: string) =>
  queryOptions({
    queryKey: chatKeys.ownProfileEditable(accountKey),
    enabled: app.profile.fetchOwnProfileEditable !== null,
    staleTime: Infinity,
    queryFn: () => app.profile.fetchOwnProfileEditable?.() ?? null
  })

export const foldersQuery = (app: ChatApp, accountKey: string) =>
  queryOptions({
    queryKey: chatKeys.folders(accountKey),
    queryFn: () => app.rooms.fetchFolders(),
    networkMode: LOCAL_READ
  })

export const channelThreadsQuery = (
  app: ChatApp,
  accountKey: string,
  roomId: string
) =>
  queryOptions({
    queryKey: chatKeys.threads(accountKey, roomId),
    queryFn: () => app.threads.fetchChannelThreads(roomId)
  })

export const pinsQuery = (app: ChatApp, accountKey: string, roomId: string) =>
  queryOptions({
    queryKey: chatKeys.pins(accountKey, roomId),
    queryFn: () => app.messages.fetchPins(roomId)
  })

export const roomMeetingsQuery = (
  app: ChatApp,
  accountKey: string,
  roomId: string
) =>
  queryOptions({
    queryKey: chatKeys.roomMeetings(accountKey, roomId),
    queryFn: () => app.meetings.fetchRoomMeetings(roomId)
  })

export const autoTranslateQuery = (app: ChatApp, accountKey: string) =>
  queryOptions({
    queryKey: chatKeys.autoTranslate(accountKey),
    queryFn: () => app.notifications.fetchAutoTranslate()
  })

export const personalizedStepsQuery = (app: ChatApp, accountKey: string) =>
  queryOptions({
    queryKey: chatKeys.personalizedSteps(accountKey),
    queryFn: () => app.notifications.fetchPersonalizedSteps().catch(() => []),
    retry: false,
    staleTime: Infinity
  })

export const autoplayQuery = (app: ChatApp, accountKey: string) =>
  queryOptions({
    queryKey: chatKeys.autoplay(accountKey),
    queryFn: () => app.notifications.fetchAutoplay()
  })

export const composerStyleQuery = (app: ChatApp, accountKey: string) =>
  queryOptions({
    queryKey: chatKeys.composerStyle(accountKey),
    queryFn: () => app.notifications.fetchComposerStyle()
  })

export const doNotDisturbQuery = (app: ChatApp, accountKey: string) =>
  queryOptions({
    queryKey: chatKeys.doNotDisturb(accountKey),
    queryFn: () => app.notifications.fetchDoNotDisturb(),
    staleTime: Infinity
  })

export const savedQuery = (app: ChatApp, accountKey: string) =>
  queryOptions({
    queryKey: chatKeys.saved(accountKey),
    queryFn: () => app.messages.fetchSavedMessages()
  })

export const taskOptionsQuery = (
  app: ChatApp,
  accountKey: string,
  boardId: string
) =>
  queryOptions({
    queryKey: chatKeys.taskOptions(accountKey, boardId),
    staleTime: 300_000,
    retry: false,
    queryFn: () =>
      app.taskEditor?.readOptions(boardId) ??
      Promise.reject(new Error('No editor of Twake Tasks'))
  })

export const driveSavesQuery = (
  app: ChatApp,
  accountKey: string,
  roomId: string
) =>
  queryOptions({
    queryKey: chatKeys.driveSaves(accountKey, roomId),
    staleTime: 60_000,
    structuralSharing: keepSameMap,
    queryFn: async (): Promise<ReadonlyMap<string, string>> => {
      try {
        const ids = await app.messages.fetchDriveSaves(roomId)
        if (ids.length === 0) return new Map()
        return (await app.driveFiles?.lookupFiles(ids)) ?? new Map()
      } catch {
        return new Map()
      }
    }
  })

export const ignoredUsersQuery = (app: ChatApp, accountKey: string) =>
  queryOptions({
    queryKey: chatKeys.ignoredUsers(accountKey),
    queryFn: () => app.members.fetchIgnoredUsers()
  })

export const canScheduleQuery = (app: ChatApp, accountKey: string) =>
  queryOptions({
    queryKey: chatKeys.canSchedule(accountKey),
    queryFn: async () => (await app.scheduled?.canSchedule()) ?? false,
    staleTime: Infinity
  })

export const scheduledMessagesQuery = (
  app: ChatApp,
  accountKey: string,
  roomId: string
) =>
  queryOptions({
    queryKey: chatKeys.scheduled(accountKey, roomId),
    queryFn: async () =>
      (await app.scheduled?.fetchScheduledMessages(roomId)) ?? [],
    retry: 1
  })

export const mailSenderQuery = (
  app: ChatApp,
  accountKey: string,
  email: string
) =>
  queryOptions({
    queryKey: chatKeys.mailSender(accountKey, email),
    queryFn: async () => (await app.contacts.findMailSender?.(email)) ?? null
  })

export const intentServiceQuery = (app: ChatApp, accountKey: string) =>
  queryOptions({
    queryKey: chatKeys.intentService(accountKey),
    queryFn: () => app.startIntentService(),
    staleTime: Infinity,
    gcTime: Infinity,
    structuralSharing: false,
    retry: false
  })
