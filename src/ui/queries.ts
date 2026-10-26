import {
  queryOptions,
  replaceEqualDeep,
  type QueryClient
} from '@tanstack/react-query'

import { type ChatApp } from '@/app/createChatApp'
import { type CallView } from '@/application/useCases/calls'
import { type ChatView } from '@/application/useCases/fetchChatView'
import { computeSpaceBadges } from '@/domain/spaceBadges'

// Keys start with the feature, then the account (twake-react-app section 4)
export const chatKeys = {
  rooms: (accountKey: string) => ['rooms', accountKey] as const,
  chatView: (accountKey: string, roomId: string) =>
    ['chat-view', accountKey, roomId] as const,
  shared: (accountKey: string, roomId: string) =>
    ['shared', accountKey, roomId] as const,
  security: (accountKey: string) => ['security', accountKey] as const,
  sync: (accountKey: string) => ['sync', accountKey] as const,
  spaceBadges: (accountKey: string) => ['space-badges', accountKey] as const,
  threads: (accountKey: string, roomId: string) =>
    ['threads', accountKey, roomId] as const,
  permissions: (accountKey: string, roomId: string) =>
    ['permissions', accountKey, roomId] as const,
  // The people of a room: named by the composer and the calls, managed by
  // the lists (power level)
  members: (accountKey: string, roomId: string) =>
    ['members', accountKey, roomId] as const,
  banned: (accountKey: string, roomId: string) =>
    ['members', accountKey, roomId, 'banned'] as const,
  person: (accountKey: string, userId: string) =>
    ['person', accountKey, userId] as const,
  ownProfile: (accountKey: string) => ['ownProfile', accountKey] as const,
  ownProfileEditable: (accountKey: string) =>
    ['ownProfileEditable', accountKey] as const,
  pins: (accountKey: string, roomId: string) =>
    ['pins', accountKey, roomId] as const,
  contactsVisibility: (accountKey: string) =>
    ['contactsVisibility', accountKey] as const,
  assistantSuggestions: (accountKey: string) =>
    ['assistantSuggestions', accountKey] as const,
  archive: (accountKey: string) => ['archive', accountKey] as const,
  folders: (accountKey: string) => ['folders', accountKey] as const,
  saved: (accountKey: string) => ['saved', accountKey] as const,
  ignoredUsers: (accountKey: string) => ['ignoredUsers', accountKey] as const,
  // Every query of the calls: invalidated when someone joins or leaves one
  calls: (accountKey: string) => ['call', accountKey] as const,
  call: (accountKey: string, roomId: string) =>
    ['call', accountKey, 'room', roomId] as const,
  incomingCalls: (accountKey: string, isSynced: boolean) =>
    ['call', accountKey, 'incoming', isSynced] as const
}

// The status (D54) is fetched each time a person is shown, not at each sync,
// and the assistant (D27) once per page: each refetch would ask ToM again.
// The address book and the invitations are ToM's too, read again by their
// screens and after each change. The children of a space are a request to
// the server (`/hierarchy`), one per space: at each sync they flooded it
// until it refused the user's requests (429), a switch of the room info
// among them; they keep their own stale time.
const NOT_FROM_SYNC = [
  'media',
  'contacts',
  'addressBook',
  'sentInvitations',
  'person',
  'ownProfileEditable',
  'sharedSettings',
  'status',
  'myBot',
  'spaceChildren'
]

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
      !NOT_FROM_SYNC.includes(String(query.queryKey[0]))
  })
}

/**
 * A read of the client as synced, which needs no network: refetched offline
 * too, or the message just sent there would show only once back online
 */
export const LOCAL_READ = 'always'

export const roomListQuery = (app: ChatApp, accountKey: string) =>
  queryOptions({
    queryKey: chatKeys.rooms(accountKey),
    queryFn: () => app.rooms.fetchRoomList(),
    networkMode: LOCAL_READ
  })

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

export const chatViewQuery = (
  app: ChatApp,
  accountKey: string,
  roomId: string
) =>
  queryOptions({
    queryKey: chatKeys.chatView(accountKey, roomId),
    queryFn: () => app.messages.fetchChatView(roomId),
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
    queryKey: ['contactNames', accountKey],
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

/** The rooms the user left or was removed from (D76). */
export const archiveQuery = (app: ChatApp, accountKey: string) =>
  queryOptions({
    queryKey: chatKeys.archive(accountKey),
    queryFn: () => app.rooms.fetchArchive()
  })

export const bannedQuery = (app: ChatApp, accountKey: string, roomId: string) =>
  queryOptions({
    queryKey: chatKeys.banned(accountKey, roomId),
    queryFn: () => app.members.fetchBannedMembers(roomId)
  })

/** The address book at ToM; empty without ToM. */
export const addressBookQuery = (app: ChatApp, accountKey: string) =>
  queryOptions({
    queryKey: ['addressBook', accountKey],
    enabled: app.contacts.fetchAddressBook !== null,
    queryFn: () => app.contacts.fetchAddressBook?.() ?? Promise.resolve([])
  })

/** The invitations the user sent; empty without ToM. */
export const sentInvitationsQuery = (app: ChatApp, accountKey: string) =>
  queryOptions({
    queryKey: ['sentInvitations', accountKey],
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

export const pinsQuery = (app: ChatApp, accountKey: string, roomId: string) =>
  queryOptions({
    queryKey: chatKeys.pins(accountKey, roomId),
    queryFn: () => app.messages.fetchPins(roomId)
  })

export const savedQuery = (app: ChatApp, accountKey: string) =>
  queryOptions({
    queryKey: chatKeys.saved(accountKey),
    queryFn: () => app.messages.fetchSavedMessages()
  })

export const ignoredUsersQuery = (app: ChatApp, accountKey: string) =>
  queryOptions({
    queryKey: chatKeys.ignoredUsers(accountKey),
    queryFn: () => app.members.fetchIgnoredUsers()
  })
