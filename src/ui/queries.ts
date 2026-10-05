import { queryOptions } from '@tanstack/react-query'

import { type ChatApp } from '@/app/createChatApp'

// Keys start with the feature, then the account (twake-react-app section 4)
export const chatKeys = {
  all: (accountKey: string) => ['chat', accountKey] as const,
  rooms: (accountKey: string) => ['rooms', accountKey] as const,
  chatView: (accountKey: string, roomId: string) =>
    ['chat-view', accountKey, roomId] as const,
  shared: (accountKey: string, roomId: string) =>
    ['shared', accountKey, roomId] as const,
  security: (accountKey: string) => ['security', accountKey] as const,
  sync: (accountKey: string) => ['sync', accountKey] as const
}

export const roomListQuery = (app: ChatApp, accountKey: string) =>
  queryOptions({
    queryKey: chatKeys.rooms(accountKey),
    queryFn: () => app.fetchRoomList()
  })

export const chatViewQuery = (
  app: ChatApp,
  accountKey: string,
  roomId: string
) =>
  queryOptions({
    queryKey: chatKeys.chatView(accountKey, roomId),
    queryFn: () => app.fetchChatView(roomId)
  })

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
