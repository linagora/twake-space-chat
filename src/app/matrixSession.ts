import { IndexedDbSearchIndex } from '@/adapters/indexeddb/IndexedDbSearchIndex'
import { WorkerSearchIndex } from '@/adapters/indexeddb/searchIndexWorker'
import { MatrixCalls } from '@/adapters/matrix/MatrixCalls'
import { MatrixConsentStore } from '@/adapters/matrix/MatrixConsentStore'
import { MatrixOwnProfile } from '@/adapters/matrix/MatrixOwnProfile'
import { MatrixPolls } from '@/adapters/matrix/MatrixPolls'
import { MatrixPresence } from '@/adapters/matrix/MatrixPresence'
import { MatrixPushPusher } from '@/adapters/matrix/MatrixPushPusher'
import { type MatrixCredentials } from '@/adapters/matrix/matrixLogin'
import {
  createStoreKey,
  forgetStoreKey,
  indexedDbSessionVault,
  readStoreKey
} from '@/adapters/matrix/persistentSession'
import { rekeyDevice } from '@/adapters/matrix/rekeyDevice'
import {
  makeSsoReauthenticate,
  type OpenSsoFallback
} from '@/adapters/matrix/ssoReauthenticate'
import {
  cryptoDatabasePrefix,
  startMatrixChat
} from '@/adapters/matrix/startMatrixChat'
import {
  chooseStoreKey,
  cryptoStoreExists,
  deleteDatabase,
  deriveSearchKey,
  REKEY_MESSAGE,
  type StoreKeySource
} from '@/adapters/matrix/storeKey'
import { type SyncStop } from '@/adapters/matrix/syncWatch'
import { type AccountPrefs } from '@/application/ports/AccountPrefs'
import { type AssistantQuestions } from '@/application/ports/AssistantQuestions'
import { type Calls } from '@/application/ports/Calls'
import { type ChatRepository } from '@/application/ports/ChatRepository'
import { type ConsentStore } from '@/application/ports/ConsentStore'
import { type Diagnostics } from '@/application/ports/Diagnostics'
import { type DriveSaves } from '@/application/ports/DriveSaves'
import { type Encryption } from '@/application/ports/Encryption'
import { type Forum } from '@/application/ports/Forum'
import { type MessageSender } from '@/application/ports/MessageSender'
import { type NotificationRules } from '@/application/ports/NotificationRules'
import { type OpenIdToken } from '@/application/ports/OpenId'
import { type OwnProfile } from '@/application/ports/OwnProfile'
import { type Polls } from '@/application/ports/Polls'
import { type Presence } from '@/application/ports/Presence'
import { type PushPusher } from '@/application/ports/PushPusher'
import { type RoomList } from '@/application/ports/RoomList'
import { type RoomListFeed } from '@/application/ports/RoomListFeed'
import { type RoomManagement } from '@/application/ports/RoomManagement'
import { type ScheduledMessages } from '@/application/ports/ScheduledMessages'
import { type SearchIndex } from '@/application/ports/SearchIndex'
import { type ServerSearch } from '@/application/ports/ServerSearch'
import { type Timelines } from '@/application/ports/Timelines'
import { type Verification } from '@/application/ports/Verification'
import { makeAssistantQuestions } from '@/application/useCases/assistantQuestions'

import { quietServices } from './supervisedServices'

export type SessionEnd = 'signed-out' | 'soft' | 'hard'

interface MatrixSessionControl {
  getOpenIdToken(): Promise<OpenIdToken>
  signOut(): Promise<void>
  stop(): void
  subscribeEnd(listener: (end: SessionEnd) => void): () => void
  subscribeSyncStopped(listener: (cause: SyncStop) => void): () => void
}

export interface MatrixServices {
  chatRepository: ChatRepository
  timelines: Timelines
  messageSender: MessageSender
  scheduledMessages: ScheduledMessages
  driveSaves: DriveSaves
  notificationRules: NotificationRules
  accountPrefs: AccountPrefs
  roomList: RoomList & RoomListFeed
  roomManagement: RoomManagement
  encryption: Encryption
  verification: Verification
  searchIndex: SearchIndex
  serverSearch: ServerSearch
  calls: Calls
  presence: Presence
  polls: Polls
  forum: Forum
  ownProfile: OwnProfile
  consentStore: ConsentStore
  pushPusher: PushPusher
  assistantQuestions: AssistantQuestions
  session: MatrixSessionControl
}

interface DeviceSearchIndex {
  index: SearchIndex
  delete(): Promise<void>
}

const searchIndexName = (credentials: MatrixCredentials): string =>
  `twake-chat-search:${cryptoDatabasePrefix(credentials)}`

export function openDeviceSearchIndex(
  credentials: MatrixCredentials,
  key: Uint8Array
): DeviceSearchIndex {
  const name = searchIndexName(credentials)
  if (typeof Worker === 'undefined') {
    const index = new IndexedDbSearchIndex(name, key)
    return {
      index,
      delete: async () => {
        await index.close().catch(() => undefined)
        indexedDB.deleteDatabase(name)
      }
    }
  }
  const worker = new Worker(
    new URL('../adapters/indexeddb/searchIndex.worker.ts', import.meta.url),
    { type: 'module' }
  )
  const index = new WorkerSearchIndex(worker, name, key)
  return {
    index,
    delete: async () => {
      await index.close().catch(() => undefined)
      worker.terminate()
      indexedDB.deleteDatabase(name)
    }
  }
}

export async function startMatrixServices(
  credentials: MatrixCredentials,
  options: {
    openSearchIndex: (key: Uint8Array) => DeviceSearchIndex
    openSsoFallback: OpenSsoFallback
    liveKitUrl: string | null
    suggestionsUserId?: string | null
    sideServiceUserId?: string | null
    openRoomId?: string | null
    diagnostics?: Diagnostics
    storeKey?: StoreKeySource
  }
): Promise<MatrixServices> {
  const vault = indexedDbSessionVault()
  const choice = await chooseStoreKey(
    options.storeKey ?? {
      read: () => readStoreKey(vault, credentials),
      create: () => createStoreKey(vault, credentials)
    },
    {
      storeExists: () => cryptoStoreExists(cryptoDatabasePrefix(credentials)),
      moveToNewDevice: () =>
        rekeyDevice(credentials, undefined, options.diagnostics)
    },
    options.diagnostics
  )
  if (choice.kind === 'rekeyed') {
    await deleteDatabase(searchIndexName(credentials))
    throw new Error(REKEY_MESSAGE)
  }
  const storeKey = choice.kind === 'key' ? choice.key : null
  const searchIndex = options.openSearchIndex(await deriveSearchKey(storeKey))
  const chat = await startMatrixChat(credentials, {
    ...(storeKey && { storageKey: storeKey }),
    searchIndex: searchIndex.index,
    ...(options.openRoomId && { openRoomId: options.openRoomId }),
    suggestionsUserId: options.suggestionsUserId ?? null,
    sideServiceUserId: options.sideServiceUserId,
    ...(options.diagnostics && { diagnostics: options.diagnostics }),
    reauthenticate: makeSsoReauthenticate(
      credentials.homeserverUrl,
      options.openSsoFallback
    )
  }).catch(async (error: unknown) => {
    try {
      await searchIndex.delete()
    } catch {
      // The start failed first: that is the error to tell
    }
    throw error
  })
  const endListeners = new Set<(end: SessionEnd) => void>()
  let hasEnded = false
  const end = (reason: SessionEnd): void => {
    if (hasEnded) return
    hasEnded = true
    for (const listener of endListeners) listener(reason)
  }
  const forgetDevice = async (): Promise<void> => {
    await forgetStoreKey(vault, credentials)
    await chat.client.clearStores({
      cryptoDatabasePrefix: cryptoDatabasePrefix(credentials)
    })
    await searchIndex.delete()
  }
  const endHard = async (): Promise<void> => {
    await forgetDevice().catch(() => undefined)
    end('hard')
  }
  let isSigningOut = false
  chat.onceLoggedOut(isSoft => {
    if (isSigningOut) return
    chat.stop()
    if (isSoft) {
      end('soft')
      return
    }
    void endHard()
  })
  const isSupervised = credentials.isSupervised === true
  const services: MatrixServices = {
    chatRepository: chat.repository,
    timelines: chat.timelines,
    messageSender: chat.messageSender,
    scheduledMessages: chat.scheduledMessages,
    driveSaves: chat.driveSaves,
    notificationRules: chat.notificationRules,
    accountPrefs: chat.accountPrefs,
    roomList: chat.roomList,
    roomManagement: chat.roomManagement,
    encryption: chat.encryption,
    verification: chat.verification,
    searchIndex: searchIndex.index,
    serverSearch: chat.serverSearch,
    calls: new MatrixCalls(
      chat.client,
      () => Promise.resolve(options.liveKitUrl),
      options.diagnostics,
      { isSupervised }
    ),
    presence: new MatrixPresence(chat.client),
    polls: new MatrixPolls(chat.client, { isSupervised }),
    forum: chat.forum,
    ownProfile: new MatrixOwnProfile(chat.client),
    consentStore: new MatrixConsentStore(chat.client),
    pushPusher: new MatrixPushPusher(chat.client),
    assistantQuestions: makeAssistantQuestions({
      chatRepository: chat.repository,
      timelines: chat.timelines
    }),
    session: {
      getOpenIdToken: () => chat.client.getOpenIdToken(),
      signOut: async () => {
        isSigningOut = true
        try {
          await chat.client.logout(true)
          chat.stop()
          await forgetDevice()
        } finally {
          end('signed-out')
        }
      },
      stop: () => {
        chat.stop()
      },
      subscribeEnd: listener => {
        endListeners.add(listener)
        return () => endListeners.delete(listener)
      },
      subscribeSyncStopped: chat.subscribeSyncStopped
    }
  }
  return isSupervised ? quietServices(services) : services
}
