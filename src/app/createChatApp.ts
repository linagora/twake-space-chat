import { type Analytics } from '@/application/ports/Analytics'
import { type ChatRepository } from '@/application/ports/ChatRepository'
import { type Encryption } from '@/application/ports/Encryption'
import {
  makeFetchSharedContent,
  makeOpenAttachment,
  makeSendAttachment,
  type FetchSharedContent,
  type OpenAttachment,
  type SendAttachment
} from '@/application/useCases/attachments'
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
  makeFetchChannelThreads,
  type FetchChannelThreads
} from '@/application/useCases/fetchChannelThreads'
import {
  makeFetchChatView,
  type FetchChatView
} from '@/application/useCases/fetchChatView'
import {
  makeFetchSpaceRoomSummaries,
  type FetchSpaceRoomSummaries
} from '@/application/useCases/fetchSpaceRoomSummaries'
import {
  makeLoadOlderMessages,
  type LoadOlderMessages
} from '@/application/useCases/loadOlderMessages'
import {
  makeMarkRoomAsRead,
  type MarkRoomAsRead
} from '@/application/useCases/markRoomAsRead'
import {
  makeSearchMessages,
  makeSetRoomMuted,
  type SearchMessages,
  type SetRoomMuted
} from '@/application/useCases/roomActions'
import {
  makeSendMessage,
  type SendMessage
} from '@/application/useCases/sendMessage'

/** What the screens receive from the composition root, through a context. */
export interface ChatApp {
  fetchChatView: FetchChatView
  fetchChannelThreads: FetchChannelThreads
  fetchSpaceRoomSummaries: FetchSpaceRoomSummaries
  sendMessage: SendMessage
  markRoomAsRead: MarkRoomAsRead
  loadOlderMessages: LoadOlderMessages
  sendAttachment: SendAttachment
  setRoomMuted: SetRoomMuted
  searchMessages: SearchMessages
  openAttachment: OpenAttachment
  fetchSharedContent: FetchSharedContent
  fetchDeviceSecurity: FetchDeviceSecurity
  verifyDevice: VerifyDevice
  restoreHistory: RestoreHistory
  setUpRecovery: SetUpRecovery
  analytics: Analytics
  /** Calls the listener after any change; returns the unsubscribe function. */
  subscribe: (listener: () => void) => () => void
}

/** The only place where the use cases get their ports. */
export function createChatApp(deps: {
  chatRepository: ChatRepository
  encryption: Encryption
  analytics: Analytics
}): ChatApp {
  const { chatRepository, encryption, analytics } = deps
  return {
    fetchChatView: makeFetchChatView({ chatRepository }),
    fetchChannelThreads: makeFetchChannelThreads({ chatRepository }),
    fetchSpaceRoomSummaries: makeFetchSpaceRoomSummaries({ chatRepository }),
    sendMessage: makeSendMessage({ chatRepository, analytics }),
    markRoomAsRead: makeMarkRoomAsRead({ chatRepository, analytics }),
    loadOlderMessages: makeLoadOlderMessages({ chatRepository, analytics }),
    sendAttachment: makeSendAttachment({ chatRepository, analytics }),
    setRoomMuted: makeSetRoomMuted({ chatRepository, analytics }),
    searchMessages: makeSearchMessages({ chatRepository, analytics }),
    openAttachment: makeOpenAttachment({ chatRepository, analytics }),
    fetchSharedContent: makeFetchSharedContent({ chatRepository }),
    fetchDeviceSecurity: makeFetchDeviceSecurity({ encryption }),
    verifyDevice: makeVerifyDevice({ encryption, analytics }),
    restoreHistory: makeRestoreHistory({ encryption, analytics }),
    setUpRecovery: makeSetUpRecovery({ encryption, analytics }),
    analytics,
    subscribe: listener => chatRepository.subscribe(listener)
  }
}
