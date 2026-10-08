import { queryOptions, replaceEqualDeep } from '@tanstack/react-query'

import { type ChatApp } from '@/app/createChatApp'
import { type ChatView } from '@/application/useCases/fetchChatView'
import { computeSpaceBadges } from '@/domain/spaceBadges'

// Keys start with the feature, then the account (twake-react-app section 4)
export const chatKeys = {
  all: (accountKey: string) => ['chat', accountKey] as const,
  rooms: (accountKey: string) => ['rooms', accountKey] as const,
  chatView: (accountKey: string, roomId: string) =>
    ['chat-view', accountKey, roomId] as const,
  shared: (accountKey: string, roomId: string) =>
    ['shared', accountKey, roomId] as const,
  security: (accountKey: string) => ['security', accountKey] as const,
  sync: (accountKey: string) => ['sync', accountKey] as const,
  spaceBadges: (accountKey: string) => ['space-badges', accountKey] as const,
  threads: (accountKey: string, roomId: string) =>
    ['threads', accountKey, roomId] as const
}

export const roomListQuery = (app: ChatApp, accountKey: string) =>
  queryOptions({
    queryKey: chatKeys.rooms(accountKey),
    queryFn: () => app.fetchRoomList()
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
      if ((await app.fetchSyncState()) !== 'ready') return null
      // A space with no unread messages is left out: Twake Space shows
      // nothing for it, and the room of a message goes to the unread ones
      return computeSpaceBadges(await app.fetchRoomList())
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
    queryFn: () => app.fetchChatView(roomId),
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
    after.hasOlderMessages === before.hasOlderMessages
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
    queryFn: () => app.fetchSharedContent(roomId)
  })

export const deviceSecurityQuery = (app: ChatApp, accountKey: string) =>
  queryOptions({
    queryKey: chatKeys.security(accountKey),
    queryFn: () => app.fetchDeviceSecurity()
  })

export const syncStateQuery = (app: ChatApp, accountKey: string) =>
  queryOptions({
    queryKey: chatKeys.sync(accountKey),
    queryFn: () => app.fetchSyncState()
  })
