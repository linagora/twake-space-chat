import { queryOptions, replaceEqualDeep } from '@tanstack/react-query'

import { type ChatApp } from '@/app/createChatApp'
import { type ChatView } from '@/application/useCases/fetchChatView'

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
  threads: (accountKey: string, roomId: string) =>
    ['threads', accountKey, roomId] as const
}

export const roomListQuery = (app: ChatApp, accountKey: string) =>
  queryOptions({
    queryKey: chatKeys.rooms(accountKey),
    queryFn: () => app.fetchRoomList()
  })

/** The threads of a room, most recently active first. */
export const roomThreadsQuery = (
  app: ChatApp,
  accountKey: string,
  roomId: string
) =>
  queryOptions({
    queryKey: chatKeys.threads(accountKey, roomId),
    queryFn: () => app.fetchChannelThreads(roomId)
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
