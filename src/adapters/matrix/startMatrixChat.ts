import {
  createClient,
  HttpApiEvent,
  Method,
  type MatrixClient
} from 'matrix-js-sdk'
import { type UIAuthCallback } from 'matrix-js-sdk/lib/interactive-auth'
import { SlidingSync } from 'matrix-js-sdk/lib/sliding-sync'

import { type Diagnostics } from '@/application/ports/Diagnostics'
import { type SearchIndex } from '@/application/ports/SearchIndex'
import {
  ASSISTANT_CONSENT_TYPE,
  ASSISTANT_REQUEST_TYPE,
  BOT_COMMANDS_TYPE,
  CALL_MEMBER_TYPE,
  FORUM_STATUS_TYPE,
  GIFS_STATE_TYPE,
  MEETING_KEY,
  PAGE_STYLE_TYPE,
  PUBLIC_PAGE_STATE_TYPE,
  SCRIBE_STATE_TYPE,
  THREAD_RESOLVED
} from '@/domain/extensions'

import { type MatrixAccountPrefs } from './MatrixAccountPrefs'
import { MatrixChatRepository } from './MatrixChatRepository'
import { type MatrixDriveSaves } from './MatrixDriveSaves'
import { MatrixForum } from './MatrixForum'
import { MatrixEncryption, RecoveryKeyHolder } from './MatrixEncryption'
import { type MatrixMessageSender } from './MatrixMessageSender'
import { type MatrixNotificationSettings } from './MatrixNotificationSettings'
import { type MatrixRoomListReader } from './MatrixRoomListReader'
import { ROOM_LIST } from './MatrixRoomListReader'
import { MatrixRoomManagement } from './MatrixRoomManagement'
import { type MatrixScheduledMessages } from './MatrixScheduledMessages'
import { MatrixServerSearch } from './MatrixServerSearch'
import { type MatrixTimelines } from './MatrixTimelines'
import { MatrixVerification } from './MatrixVerification'
import { nameRoomsAfterPeople } from './botCommands'
import { type MatrixCredentials } from './matrixLogin'
import { prefetchRelationParents } from './prefetchRelationParents'
import { quietLogger } from './quietLogger'
import { catchUpRemoteJoin } from './remoteJoin'
import { resetOnGap } from './resetOnGap'
import { historyRestorer } from './restoreHistoryWhenKeyArrives'
import { DEVICE_KEYS_DIVERGED } from './storeKey'
import { type SyncStop, watchSync } from './syncWatch'

/**
 * The state of every room the client asks for. `m.room.encryption` and the
 * members are not optional: without them the client believes an encrypted
 * room is not, and sends in clear text.
 */
const REQUIRED_STATE = [
  ['m.room.create', ''],
  ['m.room.encryption', ''],
  ['m.room.member', '$ME'],
  ['m.room.member', '$LAZY'],
  ['m.room.history_visibility', ''],
  ['m.room.join_rules', ''],
  ['m.room.tombstone', ''],
  ['m.room.name', ''],
  ['m.room.topic', ''],
  ['m.room.canonical_alias', ''],
  ['m.room.avatar', ''],
  ['m.room.power_levels', ''],
  // The messages pinned in the room (banner and info panel)
  ['m.room.pinned_events', ''],
  ['m.space.child', '*'],
  // The space a room names as its parent: a new channel shows under it at
  // once, before the space lists it
  ['m.space.parent', '*'],
  // How the page of a Broadcast looks (D90): its settings read it
  [PAGE_STYLE_TYPE, ''],
  // The GIFs of the room turned off by its owner (D146)
  [GIFS_STATE_TYPE, ''],
  // Whether its owner turned the Scribe on in an encrypted room (D215)
  [SCRIBE_STATE_TYPE, ''],
  // Whether its owner turned its public web page on (D178)
  [PUBLIC_PAGE_STATE_TYPE, ''],
  // The commands the bots of the room announce (MSC4332, phase bots)
  [BOT_COMMANDS_TYPE, '*'],
  ['m.bot.commands', '*'],
  // Who is in the call of the room (MatrixRTC, phase 7)
  [CALL_MEMBER_TYPE, '*'],
  // The threads marked resolved (D56)
  [THREAD_RESOLVED, '*'],
  // A request to bring an assistant in, and the answers to it (D132)
  [ASSISTANT_REQUEST_TYPE, '*'],
  [ASSISTANT_CONSENT_TYPE, '*'],
  // The meetings of the room (lot 3 of Meetings in Chat), one per state key
  [MEETING_KEY, '*'],
  // The status of each post of a forum, keyed by the post (D949)
  [FORUM_STATUS_TYPE, '*']
]
const TIMELINE_LIMIT = 20
const SYNC_TIMEOUT_MS = 30_000

/** The IndexedDB name of the keys of a device. */
export function cryptoDatabasePrefix(credentials: MatrixCredentials): string {
  return `twake-chat:${credentials.homeserverUrl}:${credentials.userId}:${credentials.deviceId}`
}

/**
 * Thrown by `startMatrixChat`: the keys store is not the one the server knows
 * for this device (a fresh store under a kept device id, D282). Its one-time
 * keys are refused for good, and every upload of keys after: the device is
 * abandoned for a new one.
 */
export { DEVICE_KEYS_DIVERGED }

/** Whether the server holds other keys for this device than the store. */
async function hasDivergedKeys(
  client: MatrixClient,
  diagnostics?: Diagnostics
): Promise<boolean> {
  const userId = client.getUserId()
  const deviceId = client.getDeviceId()
  const own = await client.getCrypto()?.getOwnDeviceKeys()
  if (!userId || !deviceId || !own) return false
  const published = await client.http
    .authedRequest<{
      device_keys?: Record<
        string,
        Record<string, { keys?: Record<string, string> }>
      >
    }>(Method.Post, '/keys/query', undefined, {
      device_keys: { [userId]: [deviceId] }
    })
    .catch((error: unknown) => {
      diagnostics?.report(error, { area: 'sdk', operation: 'keys-query' })
      return null
    })
  const key =
    published?.device_keys?.[userId]?.[deviceId]?.keys?.[`ed25519:${deviceId}`]
  return key !== undefined && key !== own.ed25519
}

export interface MatrixChat {
  repository: MatrixChatRepository
  roomManagement: MatrixRoomManagement
  serverSearch: MatrixServerSearch
  encryption: MatrixEncryption
  verification: MatrixVerification
  timelines: MatrixTimelines
  messageSender: MatrixMessageSender
  scheduledMessages: MatrixScheduledMessages
  driveSaves: MatrixDriveSaves
  forum: MatrixForum
  notificationRules: MatrixNotificationSettings
  accountPrefs: MatrixAccountPrefs
  roomList: MatrixRoomListReader
  client: MatrixClient
  /** Stops the sync; the session stays valid. */
  stop: () => void
  /**
   * Called once when the server ends the session (its token is dead): soft
   * when the device and its keys stay.
   */
  onceLoggedOut: (listener: (isSoft: boolean) => void) => void
  /** Called once when the sync stops for good by itself (`watchSync`). */
  subscribeSyncStopped: (listener: (cause: SyncStop) => void) => () => void
}

/**
 * The first response of the sync decides when the first message shows: 100
 * rooms cost as much again to read as to fetch (D559). The list widens by
 * itself after it.
 */
const FIRST_WINDOW_END = 29

/**
 * Starts the Matrix client of a signed-in user with Simplified Sliding Sync
 * and thread support, and the repository that serves what it syncs.
 */
export async function startMatrixChat(
  credentials: MatrixCredentials,
  options: {
    /** The keys live in the IndexedDB of the browser; false only in tests. */
    useIndexedDB?: boolean
    /**
     * Opens the keys store with this key (D218); zeroed once it is open.
     * None: the store is not encrypted (tests, old stores kept as they are).
     */
    storageKey?: Uint8Array
    /** Asked when the server wants the user to prove who they are again. */
    reauthenticate?: UIAuthCallback<void>
    /** Fed with every message read here, for the search of encrypted rooms. */
    searchIndex?: SearchIndex
    /** The room on screen: in the first request of the sync (D559). */
    openRoomId?: string
    /** `suggestions_user_id` of the well-known: no person of a direct room. */
    suggestionsUserId?: string | null
    /** The side service account, from the well-known. */
    sideServiceUserId?: string | null
    /** Where an unexpected failure of the key backup is reported. */
    diagnostics?: Diagnostics
  } = {}
): Promise<MatrixChat> {
  const recoveryKey = new RecoveryKeyHolder()
  const client = createClient({
    cryptoCallbacks: { getSecretStorageKey: recoveryKey.getSecretStorageKey },
    baseUrl: credentials.homeserverUrl,
    userId: credentials.userId,
    deviceId: credentials.deviceId,
    accessToken: credentials.accessToken,
    // A message far back is reached by one /context: its own timeline
    timelineSupport: true,
    // The SDK logs at debug by default; only warnings in production builds
    ...(process.env.NODE_ENV === 'production' && { logger: quietLogger })
  })
  const slidingSync = new SlidingSync(
    credentials.homeserverUrl,
    new Map([
      [
        ROOM_LIST,
        {
          ranges: [[0, FIRST_WINDOW_END]],
          timeline_limit: TIMELINE_LIMIT,
          required_state: REQUIRED_STATE
        }
      ]
    ]),
    { timeline_limit: TIMELINE_LIMIT, required_state: REQUIRED_STATE },
    client,
    SYNC_TIMEOUT_MS
  )
  // A room without a name is named after its people, never its assistant;
  // before the SDK listens to the sliding sync, to read the heroes first
  nameRoomsAfterPeople(client, slidingSync)
  // The history before the join of a room of another server
  catchUpRemoteJoin(client, slidingSync)
  // The messages missed while offline stay in the order of the server
  resetOnGap(client, slidingSync)
  // The first list does not wait for the parents of its relations one by one
  prefetchRelationParents(client, slidingSync)
  const repository = new MatrixChatRepository(
    client,
    slidingSync,
    options.searchIndex,
    { isSupervised: credentials.isSupervised === true }
  )
  // Before the first request: the first message does not wait for a second
  if (options.openRoomId) void repository.saveOpenRoom(options.openRoomId)
  const roomManagement = new MatrixRoomManagement(client, {
    suggestionsUserId: options.suggestionsUserId ?? null,
    sideServiceUserId: options.sideServiceUserId,
    repository
  })
  const useIndexedDB = options.useIndexedDB ?? true
  try {
    await client.initRustCrypto({
      useIndexedDB,
      // One store per account and device: a store holds the keys of one device
      // only, and the SDK refuses to open the store of another account
      cryptoDatabasePrefix: cryptoDatabasePrefix(credentials),
      ...(useIndexedDB &&
        options.storageKey && { storageKey: options.storageKey })
    })
  } finally {
    options.storageKey?.fill(0)
  }
  // Before the first upload of keys, which the server would refuse; the
  // store closed, so that the caller can delete it
  if (await hasDivergedKeys(client, options.diagnostics)) {
    client.stopClient()
    throw new Error(DEVICE_KEYS_DIVERGED)
  }
  // Without threadSupport the SDK keeps no thread: every reply would land in
  // the main timeline. Sliding sync sends only the members of the events it
  // sends ($LAZY): without lazyLoadMembers the SDK takes them for all and
  // never loads the rest (loadMembersIfNeeded, encryption targets)
  const syncStopListeners = new Set<(cause: SyncStop) => void>()
  // Before the start: the watch wraps the loop the SDK starts
  const unwatchSync = watchSync(slidingSync, cause => {
    for (const listener of syncStopListeners) listener(cause)
  })
  await client.startClient({
    slidingSync,
    threadSupport: true,
    lazyLoadMembers: true
  })
  repository.watchResponses()
  const restorer = historyRestorer(client, options.diagnostics)
  return {
    repository,
    timelines: repository.timelines,
    messageSender: repository.messageSender,
    scheduledMessages: repository.scheduledMessages,
    driveSaves: repository.driveSaves,
    forum: new MatrixForum(client),
    notificationRules: repository.notificationRules,
    accountPrefs: repository.accountPrefs,
    roomList: repository.roomList,
    roomManagement,
    serverSearch: new MatrixServerSearch(client),
    encryption: new MatrixEncryption(
      client,
      recoveryKey,
      options.reauthenticate
    ),
    verification: new MatrixVerification(client, async () => {
      // Verified by another device: it sends the secrets; then the history
      const crypto = client.getCrypto()
      await crypto?.checkKeyBackupAndEnable().catch((error: unknown) => {
        options.diagnostics?.report(error, {
          area: 'sdk',
          operation: 'check-key-backup'
        })
      })
      await restorer.restore()
    }),
    client,
    stop: () => {
      unwatchSync()
      restorer.cancel()
      client.stopClient()
    },
    onceLoggedOut: listener => {
      client.once(HttpApiEvent.SessionLoggedOut, error => {
        listener(error.data.soft_logout === true)
      })
    },
    subscribeSyncStopped: listener => {
      syncStopListeners.add(listener)
      return () => syncStopListeners.delete(listener)
    }
  }
}
