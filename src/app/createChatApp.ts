import { type Analytics } from '@/application/ports/Analytics'
import { type ChatRepository } from '@/application/ports/ChatRepository'
import { type Encryption } from '@/application/ports/Encryption'
import {
  makeFetchDeviceSecurity,
  makeRestoreHistory,
  makeVerifyDevice,
  type FetchDeviceSecurity,
  type RestoreHistory,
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
  makeMarkRoomAsRead,
  type MarkRoomAsRead
} from '@/application/useCases/markRoomAsRead'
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
  fetchDeviceSecurity: FetchDeviceSecurity
  verifyDevice: VerifyDevice
  restoreHistory: RestoreHistory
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
    fetchDeviceSecurity: makeFetchDeviceSecurity({ encryption }),
    verifyDevice: makeVerifyDevice({ encryption, analytics }),
    restoreHistory: makeRestoreHistory({ encryption, analytics }),
    analytics,
    subscribe: listener => chatRepository.subscribe(listener)
  }
}
