import { createClient, type MatrixClient } from 'matrix-js-sdk'
import { SlidingSync } from 'matrix-js-sdk/lib/sliding-sync'

import { MatrixChatRepository } from './MatrixChatRepository'
import { type MatrixCredentials } from './matrixLogin'

/** The state the mappers read: every room, newest activity first. */
const REQUIRED_STATE = [
  ['m.room.create', ''],
  ['m.room.name', ''],
  ['m.room.topic', ''],
  ['m.room.canonical_alias', ''],
  ['m.room.avatar', ''],
  ['m.room.power_levels', ''],
  ['m.space.child', '*']
]
const TIMELINE_LIMIT = 20
const SYNC_TIMEOUT_MS = 30_000

export interface MatrixChat {
  repository: MatrixChatRepository
  client: MatrixClient
  /** Stops the sync; the session stays valid. */
  stop: () => void
}

/**
 * Starts the Matrix client of a signed-in user with Simplified Sliding Sync
 * and thread support, and the repository that serves what it syncs.
 */
export async function startMatrixChat(
  credentials: MatrixCredentials
): Promise<MatrixChat> {
  const client = createClient({
    baseUrl: credentials.homeserverUrl,
    userId: credentials.userId,
    deviceId: credentials.deviceId,
    accessToken: credentials.accessToken
  })
  const slidingSync = new SlidingSync(
    credentials.homeserverUrl,
    new Map([
      [
        'all',
        {
          ranges: [[0, 99]],
          timeline_limit: TIMELINE_LIMIT,
          required_state: REQUIRED_STATE
        }
      ]
    ]),
    { timeline_limit: TIMELINE_LIMIT, required_state: REQUIRED_STATE },
    client,
    SYNC_TIMEOUT_MS
  )
  const repository = new MatrixChatRepository(client, slidingSync)
  // Without threadSupport the SDK keeps no thread: every reply would land in
  // the main timeline
  await client.startClient({ slidingSync, threadSupport: true })
  return {
    repository,
    client,
    stop: () => {
      client.stopClient()
    }
  }
}
