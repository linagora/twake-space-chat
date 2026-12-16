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

// Keys start with the feature, then the account (twake-react-app section 4)
export const chatKeys = {
  rooms: (accountKey: string) => ['rooms', accountKey] as const,
  invites: (accountKey: string) => ['invites', accountKey] as const,
  // Around a message far back, the anchor goes last: the key without it is
  // the prefix every invalidation of the room uses, and still hits it
  chatView: (accountKey: string, roomId: string, anchorEventId?: string) =>
    anchorEventId
      ? (['chat-view', accountKey, roomId, anchorEventId] as const)
      : (['chat-view', accountKey, roomId] as const),
  // Every chat view of the account, whatever the room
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
  // The people of a room: named by the composer and the calls, managed by
  // the lists (power level)
  members: (accountKey: string, roomId: string) =>
    ['members', accountKey, roomId] as const,
  banned: (accountKey: string, roomId: string) =>
    ['members', accountKey, roomId, 'banned'] as const,
  // The Members tab: never the partial list another screen cached (#1361)
  membersStrict: (accountKey: string, roomId: string) =>
    ['members', accountKey, roomId, 'strict'] as const,
  // The members the client holds already, never a /members request (D944)
  membersKnown: (accountKey: string, roomId: string) =>
    ['members', accountKey, roomId, 'known'] as const,
  // Not under `members`: their invalidation would reload the form of Calendar
  meetingAttendees: (accountKey: string, roomId: string, userId: string) =>
    ['meeting-attendees', accountKey, roomId, userId] as const,
  person: (accountKey: string, userId: string) =>
    ['person', accountKey, userId] as const,
  ownProfile: (accountKey: string) => ['ownProfile', accountKey] as const,
  // The person of Chat behind the sender of a shared e-mail
  mailSender: (accountKey: string, email: string) =>
    ['mail-sender', accountKey, email] as const,
  // The service of the intent the page `/intents` answers: one per page
  intentService: (accountKey: string) =>
    ['intent-service', accountKey] as const,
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
  archive: (accountKey: string) => ['archive', accountKey] as const,
  folders: (accountKey: string) => ['folders', accountKey] as const,
  saved: (accountKey: string) => ['saved', accountKey] as const,
  driveSaves: (accountKey: string, roomId: string) =>
    ['drive-saves', accountKey, roomId] as const,
  ignoredUsers: (accountKey: string) => ['ignoredUsers', accountKey] as const,
  // Every query of the calls: invalidated when someone joins or leaves one
  calls: (accountKey: string) => ['call', accountKey] as const,
  call: (accountKey: string, roomId: string) =>
    ['call', accountKey, 'room', roomId] as const,
  incomingCalls: (accountKey: string, isSynced: boolean) =>
    ['call', accountKey, 'incoming', isSynced] as const,
  // The queries below were written inline in the screens (issue 739)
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
  // Not room-scoped: global account data, which a change of no room moves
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
  // « Schedule message » (#1185): what the server can do, and holds for a room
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
  // same prefix as recoveryKeyKept so the sync invalidation covers it too
  recoveryKeyMatch: (accountKey: string) =>
    ['recovery-key-kept', accountKey, 'match'] as const,
  ownDeviceKey: (accountKey: string) => ['own-device-key', accountKey] as const,
  analyticsConsent: (accountKey: string, syncState: unknown) =>
    ['analytics-consent', accountKey, syncState] as const,
  // ToM's: the assistant, the address book, the invitations, the names
  myBot: (accountKey: string) => ['myBot', accountKey] as const,
  assistantRoom: (accountKey: string) => ['assistantRoom', accountKey] as const,
  addressBook: (accountKey: string) => ['addressBook', accountKey] as const,
  sentInvitations: (accountKey: string) =>
    ['sentInvitations', accountKey] as const,
  contactNames: (accountKey: string) => ['contactNames', accountKey] as const,
  // Pictures and files: every media of the account, then one of them
  mediaAll: (accountKey: string) => ['media', accountKey] as const,
  // Not under « media »: its data is no blob URL to revoke
  mediaOrigin: (accountKey: string) => ['mediaOrigin', accountKey] as const,
  mediaUrl: (
    accountKey: string,
    mxcUrl: string | null,
    size: unknown,
    method: unknown
  ) => ['media', accountKey, mxcUrl, size, method] as const,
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
  // The attachment of a message, by whether its stream is off
  mediaAttachmentStream: (
    accountKey: string,
    roomId: string,
    messageId: string,
    isOff: boolean
  ) => ['media', accountKey, 'attachment', roomId, messageId, isOff] as const,
  // Not per account: the devices of this machine
  preCallDevices: () => ['pre-call-devices'] as const
}

/** How long a media stays in memory once no screen shows it. */
export const MEDIA_GC_MS = 5 * 60 * 1000

type ChatKeys = typeof chatKeys
/** The first segment of every key of the registry */
export type KeyHead = {
  [K in keyof ChatKeys]: ReturnType<ChatKeys[K]>[0]
}[keyof ChatKeys]

/**
 * Whether `refreshAccount` refetches the queries of a key at each sync. A
 * new key must choose (the type fails without an entry). The ones that do
 * not follow the sync: the status and the presence (D54), set by the poll
 * that `LiveUpdates` listens to (a request per person and per sync before);
 * the preview of a link, which does not change (D531), and the one of a room
 * the user is not in, which may cross to another server, read again after a
 * join; the assistant (D27),
 * once per page: each refetch would ask ToM again. The address book and the invitations are ToM's too, read again by
 * their screens and after each change. The children of a space are a request
 * to the server (`/hierarchy`), one per space: at each sync they flooded it
 * until it refused the user's requests (429); they keep their own stale time.
 */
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
  // The devices of the machine, no account: read when the pre-call opens
  'pre-call-devices': false,
  // Read once per opening of the room: the read may ask the server for the
  // first events of each room of two with the person (is_direct)
  'conversation-of': false,
  members: true,
  // Read once per opening of « Schedule a meeting »: a refetch reloads the form
  'meeting-attendees': false,
  person: false,
  ownProfile: true,
  ownProfileEditable: false,
  // ToM, asked once per page; the service of an intent is made once
  'mail-sender': false,
  'intent-service': false,
  pins: true,
  'room-meetings': true,
  contactsVisibility: true,
  dismissedQuestions: true,
  questionPopups: true,
  assistantSuggestions: true,
  // Changed by its owner alone, read again after each action
  bots: false,
  archive: true,
  folders: true,
  saved: true,
  // Once per opening of the room: each read is a LOOKUP in Drive
  'drive-saves': false,
  ignoredUsers: true,
  call: true,
  'user-trust': true,
  notificationSettings: true,
  webPush: true,
  spaceChildren: false,
  status: false,
  presence: false,
  // The calendar is read again by its own timer, not at each sync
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
  // The master push rule: set by its subscription (useDoNotDisturb); a read
  // at each sync could lag a save and turn the bell back for a moment
  doNotDisturb: false,
  typing: true,
  messageReaders: true,
  messageVersions: true,
  identityWarnings: true,
  'link-preview': false,
  // Another service's page, read when shown and after a minute (not per sync)
  task: false,
  'drive-share': false,
  // The sections and members of a board, read when a menu of a card opens
  'task-options': false,
  // A message of another room, maybe asked to the server: once per page, as
  // the preview of a web link, never one request per card at each sync
  'linked-message': false,
  botCommands: true,
  activity: true,
  followRequests: true,
  pageStyle: true,
  sharedSettings: false,
  canSchedule: false,
  // A request to the server: read again by `useScheduledMessages` alone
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

/**
 * Refetches what the account shows. Pictures do not change with a message,
 * and the contacts, the common settings and the assistant of ToM do not come
 * from the sync: they stay cached.
 */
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

// Queries keyed by the room they show, at [2]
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
// What the room list and its neighbours show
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
// The kinds that move the queries of neither a room nor the list
const MOVES_OTHERS: ReadonlySet<Change['kind']> = new Set([
  'account',
  'crypto',
  'all'
])

/** Whether a change moves a query of a room (`ROOM_SCOPED`). */
function movesRoom(queryKey: readonly unknown[], change: Change): boolean {
  const { kind, roomId } = change
  // The account data of no room moves none; a crypto change without a room
  // moves them all
  if (kind === 'sync' || (kind === 'account' && roomId === undefined))
    return false
  return roomId === undefined || queryKey[2] === roomId
}

/** Whether a change moves a query that follows the sync. */
function isAffectedBy(queryKey: readonly unknown[], change: Change): boolean {
  const { kind, roomId } = change
  if (kind === 'all') return true
  const head = String(queryKey[0])
  // A change of a room without a room, or of a kind unknown here: all
  if (roomId === undefined && !['account', 'crypto', 'sync'].includes(kind))
    return true
  // The room list shows who types too: `LiveUpdates` reads it, slowly
  if (kind === 'typing') return head === 'typing' && queryKey[2] === roomId
  // The unread threads of every room move with a message or a receipt, not
  // with each end of a response nor with a typing
  if (head === 'unread-threads') return kind !== 'sync'
  if (LIST_LEVEL.has(head)) return true
  if (ROOM_SCOPED.has(head)) return movesRoom(queryKey, change)
  return MOVES_OTHERS.has(kind)
}

/** The first reads already due to be read again once they end. */
const firstReadsToRepeat = new WeakSet<Query>()

/**
 * Reads again, once it ends, every matching query whose first read is on its
 * way: that read began before the change and may answer the state of before
 * it, and `invalidateQueries` starts no new read for a query without data,
 * it joins the one in flight. Nothing is cancelled (a slow first read would
 * start again at every change, and still run in the worker), and a first
 * read is repeated once, however many changes came during it. Later reads
 * have data: TanStack Query restarts those by itself. Local reads only
 * (`LOCAL_READ`: the room list, a view…): at start-up most queries are in
 * their first read, and one that asks the server would ask it twice.
 */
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
      // Read at once while a screen shows it, else when one shows it again
      void queryClient.invalidateQueries({ predicate: each => each === query })
    }
    // A failed first read is read again too
    void query.promise?.then(again, again)
  }
}

/**
 * Refetches the queries that depend on what changed (a typing in another
 * room leaves the open one alone); a change of an unknown kind refetches
 * everything `refreshAccount` does. A change that comes during the first
 * read of a query is not lost (`repeatFirstReads`).
 *
 * `invalidateQueries` reuses a read in flight of a query that has no data
 * yet: after the first sync (`isFirstSync`) the read of the room list began
 * before the sync and would answer the list of before it, so it is cancelled
 * first and a new one starts. The room list alone: a cancelled read still
 * runs in the worker (`rpc.ts` carries no abort), and the other reads may ask
 * the server (the pins out of the timeline, the own profile), which would
 * then be asked twice. Later reads in flight have data, which TanStack Query
 * cancels by itself.
 * Used by: LiveUpdates.
 */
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
  // Synchronous: the cancelled query is idle again before the refetch
  if (isFirstSync)
    void queryClient.cancelQueries({
      queryKey: chatKeys.rooms(accountKey),
      exact: true,
      fetchStatus: 'fetching'
    })
  repeatFirstReads(queryClient, predicate)
  return queryClient.invalidateQueries({ predicate })
}

/**
 * A read of the client as synced, which needs no network: refetched offline
 * too, or the message just sent there would show only once back online
 */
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
    // Not kept: a count from the last visit would open the room at its end
    // and read what came since, unseen
    gcTime: 0
  })

/** Where the « @ » button of a conversation jumps to, oldest first. */
export const unreadMentionsQuery = (
  app: ChatApp,
  accountKey: string,
  roomId: string
) =>
  queryOptions({
    queryKey: chatKeys.unreadMentions(accountKey, roomId),
    queryFn: () => app.rooms.fetchUnreadMentions(roomId),
    networkMode: LOCAL_READ,
    // Not kept: a list from the last visit would jump to a message read since
    gcTime: 0
  })

/**
 * « Advanced settings » of a room: desktop and mobile notifications, follow
 * every thread, badge every new message. Global account data and push rules:
 * refetched by `LiveUpdates` at every change of the account, so a change
 * made in another tab or on another device shows. Used by:
 * RoomNotificationPrefsDialog.
 */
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

/**
 * Who « Schedule a meeting » invites (D672), read once each time its dialog
 * opens: the members of the room, by the addresses of the address book the
 * app already holds (`addressBookQuery`, read at most once and kept). A
 * failed read gives an empty form; `isBookUnreadable` says the book was the
 * cause (ToM down), which a failed read leaves out of the cache: the next
 * opening reads it again. Used by: MeetingDialog.
 */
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
    // Read once per opening: never again while the form is filled in
    staleTime: Infinity,
    gcTime: 0
  })
}

/** The threads the user takes part in with unread replies, in every room. */
export const unreadThreadsQuery = (app: ChatApp, accountKey: string) =>
  queryOptions({
    queryKey: chatKeys.unreadThreads(accountKey),
    queryFn: () => app.threads.fetchUnreadThreads(),
    networkMode: LOCAL_READ,
    // Not kept: a count from earlier would open a window for a read thread
    gcTime: 0
  })

export const roomListQuery = (app: ChatApp, accountKey: string) =>
  queryOptions({
    queryKey: chatKeys.rooms(accountKey),
    queryFn: () => app.rooms.fetchRoomList(),
    networkMode: LOCAL_READ,
    structuralSharing: keepUnchangedRooms
  })

/** The invitations from another server, which the person answers (D556). */
export const invitesQuery = (app: ChatApp, accountKey: string) =>
  queryOptions({
    queryKey: chatKeys.invites(accountKey),
    queryFn: () => app.rooms.fetchInvites(),
    networkMode: LOCAL_READ
  })

/**
 * Keeps the identity of every room that did not change, so that the memoised
 * rows of the list draw only what did. The default sharing compares by
 * position: a room moving to the top shifts every room above its old place.
 */
function keepUnchangedRooms(previous: unknown, next: unknown): unknown {
  const before = previous as readonly RoomListEntry[] | undefined
  const after = next as readonly RoomListEntry[] | undefined
  if (!before || !after) return next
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

/** What `@linagora/twake-embed` takes in one message. */
const MAX_BADGES = 1_000
const MAX_COUNT = 1_000_000

/**
 * The badges of the spaces for Twake Space (D66), null until the first sync.
 * One query reads the state of the sync, then the list: two queries would
 * answer apart, and the list of the last session could go out once the sync
 * says it is ready. It holds because the state only goes from `initial` to
 * `ready`, never back: a list read after `ready` is the one of the sync.
 */
export const spaceBadgesQuery = (app: ChatApp, accountKey: string) =>
  queryOptions({
    queryKey: chatKeys.spaceBadges(accountKey),
    queryFn: async () => {
      if ((await app.rooms.fetchSyncState()) !== 'ready') return null
      // A space with no unread messages is left out: Twake Space shows
      // nothing for it, and the room of a message goes to the unread ones
      return computeSpaceBadges(await app.rooms.fetchRoomList())
        .filter(({ count }) => count > 0)
        .slice(0, MAX_BADGES)
        .map(({ spaceId, count }) => ({
          resourceId: spaceId,
          count: Math.min(count, MAX_COUNT)
        }))
    }
  })

/** A room by id or address, joined or not, on any server (MSC3266). */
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

/**
 * The view of a room: its info and its latest messages, or the messages
 * around `anchorEventId` after a jump to a message far back.
 *
 * Used by: useConversationRoom, InfoPanel, NotificationsWatcher.
 */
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

/**
 * Keeps the identity of every message that did not change, so that the
 * memoised `MessageItem` renders only what did. The default sharing of the
 * query compares the messages by position: a page of older messages shifts
 * every position, and all of them would render again.
 */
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

/** How much of the room list the sync has brought; refetched at each sync. */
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

/**
 * The person of a room of two and the conversation with them. The adapter
 * finds the candidate rooms with the room index fetched at start, loads the
 * missing ones, then decides, with no wait for the whole room list (D774).
 * A failed read rejects: TanStack Query reads it again when the pane mounts
 * again.
 */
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

/** User id to the name the user gave that contact (D302). */
export const contactNamesQuery = (app: ChatApp, accountKey: string) =>
  queryOptions({
    queryKey: chatKeys.contactNames(accountKey),
    queryFn: () => app.contacts.fetchContactNames()
  })

export const membersQuery = (
  app: ChatApp,
  accountKey: string,
  roomId: string
) =>
  queryOptions({
    queryKey: chatKeys.members(accountKey, roomId),
    queryFn: () => app.members.fetchMembers(roomId)
  })

/**
 * The members the client already holds, for what is read on every opened
 * room: no `/members` request. Under its own key, so that the partial list
 * never serves a screen that needs the full one.
 */
export const knownMembersQuery = (
  app: ChatApp,
  accountKey: string,
  roomId: string
) =>
  queryOptions({
    queryKey: chatKeys.membersKnown(accountKey, roomId),
    queryFn: () => app.members.fetchMembers(roomId, { knownOnly: true })
  })

/**
 * The members for the Members tab: a failure of the full list is an error, to
 * say so, rather than the members already known (#1361). Under its own key,
 * which the invalidation of `members` reaches too.
 */
export const strictMembersQuery = (
  app: ChatApp,
  accountKey: string,
  roomId: string
) =>
  queryOptions({
    queryKey: chatKeys.membersStrict(accountKey, roomId),
    queryFn: () => app.members.fetchMembers(roomId, { strict: true })
  })

/** The rooms the user left or was removed from (D76). */
export const archiveQuery = (app: ChatApp, accountKey: string) =>
  queryOptions({
    queryKey: chatKeys.archive(accountKey),
    queryFn: () => app.rooms.fetchArchive()
  })

/**
 * When the archive is read again while a room that is gone is on screen: it
 * is written after the sync, so every second until it lists the room (a
 * local read), ten times at most: a room that never was is not in it.
 * Used by: useConversationRoom (as `refetchInterval`).
 */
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

/**
 * The address book the app already holds, never stale here: read from ToM
 * the first time only, again after a failed read (left out of the cache).
 * Of the account, which the key holds. Used by: meetingAttendeesQuery,
 * useScheduleMeeting (the Matrix ids of the attendees of a new meeting).
 */
export const readAddressBookOnce = (
  app: ChatApp,
  queryClient: QueryClient,
  accountKey: string
): Promise<readonly Contact[]> =>
  queryClient.query({
    ...addressBookQuery(app, accountKey),
    staleTime: 'static'
  })

/** How long the typing rests before a search goes out (#1363). */
export const TYPING_SETTLE_MS = 250

/** Resolves after `ms`; rejects at once when `signal` aborts. */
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

/**
 * The people of the directory of ToM for `text`, asked once the typing rests
 * (#1363): each lookup is taken from a rate limit of 100 a minute.
 *
 * How it works: the query of each key waits `TYPING_SETTLE_MS` before it asks.
 * Its `signal` is read, so TanStack Query cancels it when the next key gives
 * the field another query key: only the text the user stopped on reaches ToM.
 * The same signal goes down to the request of ToM (`searchContacts`,
 * `Directory.fetchContacts`), so a lookup already sent is aborted too.
 *
 * Used by: useContactChoices, RoomList (the people under the rooms).
 */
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

/** The address book at ToM; empty without ToM, an error while ToM is down. */
export const addressBookQuery = (app: ChatApp, accountKey: string) =>
  queryOptions({
    queryKey: chatKeys.addressBook(accountKey),
    enabled: app.contacts.fetchAddressBook !== null,
    queryFn: () => app.contacts.fetchAddressBook?.() ?? Promise.resolve([])
  })

/** The invitations the user sent; empty without ToM. */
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

/**
 * The threads of a room, most recently active first: the open question of
 * the room (useOpenQuestion) and the dialog « Move to thread » share them.
 */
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

/**
 * The meetings associated with a room and whether the user may change them:
 * the section « Meetings » of its info pane, its « See all », and
 * « Associate with the room » of a card. Read again with the room's state.
 */
export const roomMeetingsQuery = (
  app: ChatApp,
  accountKey: string,
  roomId: string
) =>
  queryOptions({
    queryKey: chatKeys.roomMeetings(accountKey, roomId),
    queryFn: () => app.meetings.fetchRoomMeetings(roomId)
  })

/**
 * The language of the automatic translation, null while off (D617): read
 * once per pane (useMessageActions) and by the settings, never per message.
 */
export const autoTranslateQuery = (app: ChatApp, accountKey: string) =>
  queryOptions({
    queryKey: chatKeys.autoTranslate(accountKey),
    queryFn: () => app.notifications.fetchAutoTranslate()
  })

/**
 * The steps of the first-run dialog seen by the account: read once when the
 * dialog decides whether to open. No retry (the dialog must not wait) and a
 * failure counts as none, the browser's own memory then decides.
 */
export const personalizedStepsQuery = (app: ChatApp, accountKey: string) =>
  queryOptions({
    queryKey: chatKeys.personalizedSteps(accountKey),
    queryFn: () => app.notifications.fetchPersonalizedSteps().catch(() => []),
    retry: false,
    staleTime: Infinity
  })

/**
 * Whether animated images play by themselves, null while not chosen: read by
 * useAutoplay and by the weekly settings snapshot.
 */
export const autoplayQuery = (app: ChatApp, accountKey: string) =>
  queryOptions({
    queryKey: chatKeys.autoplay(accountKey),
    queryFn: () => app.notifications.fetchAutoplay()
  })

/**
 * The composer of the account (D681): read where a composer is drawn and by
 * the settings; the new one while nothing is known.
 */
export const composerStyleQuery = (app: ChatApp, accountKey: string) =>
  queryOptions({
    queryKey: chatKeys.composerStyle(accountKey),
    queryFn: () => app.notifications.fetchComposerStyle()
  })

/**
 * « Do not disturb », the master push rule of the account (D652): read once,
 * then kept by its subscription (useDoNotDisturb). Never stale: the read is
 * the cache of the client, which a save changes only once the rules come
 * back from the server, so a read again on mount could undo a press.
 */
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

/**
 * The sections and the members of a board of Twake Tasks, for the menus of a
 * card: loaded when the first menu opens, kept five minutes for every card of
 * the board.
 */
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

/** The marks of the room, then their files in Drive; empty when either read fails. */
export const driveSavesQuery = (
  app: ChatApp,
  accountKey: string,
  roomId: string
) =>
  queryOptions({
    queryKey: chatKeys.driveSaves(accountKey, roomId),
    staleTime: 60_000,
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

/** Whether the homeserver schedules messages (MSC4140): asked once a page. */
export const canScheduleQuery = (app: ChatApp, accountKey: string) =>
  queryOptions({
    queryKey: chatKeys.canSchedule(accountKey),
    queryFn: async () => (await app.scheduled?.canSchedule()) ?? false,
    staleTime: Infinity
  })

/** The messages the user scheduled in a room (#1185), the next to go first. */
export const scheduledMessagesQuery = (
  app: ChatApp,
  accountKey: string,
  roomId: string
) =>
  queryOptions({
    queryKey: chatKeys.scheduled(accountKey, roomId),
    queryFn: async () =>
      (await app.scheduled?.fetchScheduledMessages(roomId)) ?? [],
    // One more try, then the screen says it failed and offers Retry
    retry: 1
  })

/**
 * The person of Chat whose e-mail is the sender's (ToM), or null: none, or
 * no ToM.
 */
export const mailSenderQuery = (
  app: ChatApp,
  accountKey: string,
  email: string
) =>
  queryOptions({
    queryKey: chatKeys.mailSender(accountKey, email),
    queryFn: async () => (await app.contacts.findMailSender?.(email)) ?? null
  })

/**
 * The service of the intent of Twake Mail this page answers, and the e-mail
 * it was given (null when that is not an e-mail of the contract). Made once
 * per page: cozy-interapp tells Twake Mail that the service is ready, and
 * asking twice would tell it twice. Reads the intent with the token of the
 * stack of the workplace, and rejects without it.
 */
export const intentServiceQuery = (app: ChatApp, accountKey: string) =>
  queryOptions({
    queryKey: chatKeys.intentService(accountKey),
    queryFn: () => app.startIntentService(),
    staleTime: Infinity,
    gcTime: Infinity,
    structuralSharing: false,
    retry: false
  })
