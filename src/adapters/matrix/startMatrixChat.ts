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
  ['m.room.pinned_events', ''],
  ['m.space.child', '*'],
  ['m.space.parent', '*'],
  [PAGE_STYLE_TYPE, ''],
  [GIFS_STATE_TYPE, ''],
  [SCRIBE_STATE_TYPE, ''],
  [PUBLIC_PAGE_STATE_TYPE, ''],
  [BOT_COMMANDS_TYPE, '*'],
  ['m.bot.commands', '*'],
  [CALL_MEMBER_TYPE, '*'],
  [THREAD_RESOLVED, '*'],
  [ASSISTANT_REQUEST_TYPE, '*'],
  [ASSISTANT_CONSENT_TYPE, '*'],
  [MEETING_KEY, '*'],
  [FORUM_STATUS_TYPE, '*']
]
const TIMELINE_LIMIT = 20
const SYNC_TIMEOUT_MS = 30_000

export function cryptoDatabasePrefix(credentials: MatrixCredentials): string {
  return `twake-chat:${credentials.homeserverUrl}:${credentials.userId}:${credentials.deviceId}`
}

export { DEVICE_KEYS_DIVERGED }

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
  stop: () => void
  onceLoggedOut: (listener: (isSoft: boolean) => void) => void
  subscribeSyncStopped: (listener: (cause: SyncStop) => void) => () => void
}

const FIRST_WINDOW_END = 29

export async function startMatrixChat(
  credentials: MatrixCredentials,
  options: {
    useIndexedDB?: boolean
    storageKey?: Uint8Array
    reauthenticate?: UIAuthCallback<void>
    searchIndex?: SearchIndex
    openRoomId?: string
    suggestionsUserId?: string | null
    sideServiceUserId?: string | null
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
    timelineSupport: true,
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
  nameRoomsAfterPeople(client, slidingSync)
  catchUpRemoteJoin(client, slidingSync)
  resetOnGap(client, slidingSync)
  prefetchRelationParents(client, slidingSync)
  const repository = new MatrixChatRepository(
    client,
    slidingSync,
    options.searchIndex,
    { isSupervised: credentials.isSupervised === true }
  )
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
      cryptoDatabasePrefix: cryptoDatabasePrefix(credentials),
      ...(useIndexedDB &&
        options.storageKey && { storageKey: options.storageKey })
    })
  } finally {
    options.storageKey?.fill(0)
  }
  if (await hasDivergedKeys(client, options.diagnostics)) {
    client.stopClient()
    throw new Error(DEVICE_KEYS_DIVERGED)
  }
  const syncStopListeners = new Set<(cause: SyncStop) => void>()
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
