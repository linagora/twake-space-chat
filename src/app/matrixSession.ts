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
import { type Forum } from '@/application/ports/Forum'
import { type Encryption } from '@/application/ports/Encryption'
import { type MessageSender } from '@/application/ports/MessageSender'
import { type NotificationRules } from '@/application/ports/NotificationRules'
import { type OpenIdToken } from '@/application/ports/OpenId'
import { type OwnProfile } from '@/application/ports/OwnProfile'
import { type Polls } from '@/application/ports/Polls'
import { type Presence } from '@/application/ports/Presence'
import { type PushPusher } from '@/application/ports/PushPusher'
import { type RoomList } from '@/application/ports/RoomList'
import { type RoomManagement } from '@/application/ports/RoomManagement'
import { type ScheduledMessages } from '@/application/ports/ScheduledMessages'
import { type SearchIndex } from '@/application/ports/SearchIndex'
import { type ServerSearch } from '@/application/ports/ServerSearch'
import { type Timelines } from '@/application/ports/Timelines'
import { type Verification } from '@/application/ports/Verification'
import { makeAssistantQuestions } from '@/application/useCases/assistantQuestions'

import { quietServices } from './supervisedServices'

/**
 * Why the Matrix session ended: the user signed out (here or in another
 * tab), or the server ended it, softly (the device and its keys stay) or not.
 */
export type SessionEnd = 'signed-out' | 'soft' | 'hard'

/** The Matrix session itself, beside the ports it serves. */
interface MatrixSessionControl {
  /** For the services that take an OpenID token, never the access token. */
  getOpenIdToken(): Promise<OpenIdToken>
  /** Signs out on the server, then forgets the keys and the search index. */
  signOut(): Promise<void>
  /** Stops the client and its keys store: another owner took them (D19). */
  stop(): void
  /** Called once when the session ends. */
  subscribeEnd(listener: (end: SessionEnd) => void): () => void
  /**
   * Called once when the sync of the client stops for good by itself while
   * the session goes on (`watchSync`): the screens no longer update.
   */
  subscribeSyncStopped(listener: (cause: SyncStop) => void): () => void
}

/** What the Matrix client serves to the app, wherever it runs. */
export interface MatrixServices {
  chatRepository: ChatRepository
  timelines: Timelines
  messageSender: MessageSender
  scheduledMessages: ScheduledMessages
  driveSaves: DriveSaves
  notificationRules: NotificationRules
  accountPrefs: AccountPrefs
  roomList: RoomList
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

/** The search index of a device, and how to delete it with its key. */
interface DeviceSearchIndex {
  index: SearchIndex
  delete(): Promise<void>
}

const searchIndexName = (credentials: MatrixCredentials): string =>
  `twake-chat-search:${cryptoDatabasePrefix(credentials)}`

/**
 * The search index of a device (D21), in a worker of its own: indexing and
 * search stay off the thread of the client, page or shared worker alike.
 */
export function openDeviceSearchIndex(
  credentials: MatrixCredentials,
  key: Uint8Array
): DeviceSearchIndex {
  const name = searchIndexName(credentials)
  // ponytail: a shared worker that may not start a worker (Safari before
  // 15.5) keeps the index on its own thread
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
    // The worker lets go of the database, then it can be deleted with its key
    delete: async () => {
      await index.close().catch(() => undefined)
      worker.terminate()
      indexedDB.deleteDatabase(name)
    }
  }
}

/**
 * Starts the Matrix client of a session and the ports it serves. Runs in the
 * shared worker of the tabs, or in the page where there is none (D19).
 */
export async function startMatrixServices(
  credentials: MatrixCredentials,
  options: {
    openSearchIndex: (key: Uint8Array) => DeviceSearchIndex
    /** Shows the SSO fallback page of Synapse to the user (D20). */
    openSsoFallback: OpenSsoFallback
    /** The LiveKit server of the calls, from the well-known. */
    liveKitUrl: string | null
    /** The listener of the suggestions, from the well-known (D74). */
    suggestionsUserId?: string | null
    /** The side service account, from the well-known. */
    sideServiceUserId?: string | null
    /** The room on screen when the page starts. */
    openRoomId?: string | null
    /** Where an unexpected failure of the calls is reported (the worker). */
    diagnostics?: Diagnostics
    /**
     * Where the key of the keys store is read and made: the tab that starts
     * the client, for the shared worker (D899). A page that runs the client
     * itself omits it and uses its own vault.
     */
    storeKey?: StoreKeySource
  }
): Promise<MatrixServices> {
  // Deleting a record is no CryptoKey: the worker may do it (D899)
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
    // The old device is gone from the server: its stores go, then the page
    // signs in again on a new one
    await deleteDatabase(searchIndexName(credentials))
    throw new Error(REKEY_MESSAGE)
  }
  const storeKey = choice.kind === 'key' ? choice.key : null
  // Before the store takes the key and zeroes it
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
    // A device abandoned (D282): its index let go of, for the page to delete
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
    // The key first: without it what stays on disk opens no more
    await forgetStoreKey(vault, credentials)
    await chat.client.clearStores({
      cryptoDatabasePrefix: cryptoDatabasePrefix(credentials)
    })
    await searchIndex.delete()
  }
  // The keys of a device the server removed are useless anyway
  const endHard = async (): Promise<void> => {
    await forgetDevice().catch(() => undefined)
    end('hard')
  }
  let isSigningOut = false
  chat.onceLoggedOut(isSoft => {
    // The sync still running when the user signs out meets the dead token
    if (isSigningOut) return
    chat.stop()
    // Soft logout: the device and its keys stay; signing in again resumes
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
          // Server side too: the token and the device go, as in any sign-out
          await chat.client.logout(true)
          chat.stop()
          // Then the keys and the cache of this device, which no longer exists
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
