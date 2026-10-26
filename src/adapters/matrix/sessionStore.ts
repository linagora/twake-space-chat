import { REQUEST_TIMEOUT_MS } from '@/adapters/http'
import { isRecord } from '@/domain/json'

import { type MatrixCredentials } from './matrixLogin'
import { matrixRetryAfterMs } from './retryAfter'

/**
 * Whether the homeserver still accepts the token (it may have expired).
 * Only a 401 says no: a 429, a 5xx or a lost network keeps the session, the
 * sync will retry.
 */
export async function isSessionValid(
  credentials: MatrixCredentials
): Promise<boolean> {
  try {
    const response = await fetch(
      `${credentials.homeserverUrl}/_matrix/client/v3/account/whoami`,
      {
        headers: { Authorization: `Bearer ${credentials.accessToken}` },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
      }
    )
    return response.status !== 401
  } catch {
    // Offline: keep the session
    return true
  }
}

/** Seconds to wait when the homeserver refused for too many requests. */
export function readRetryAfterSeconds(error: unknown): number | null {
  if (!isRecord(error) || error.httpStatus !== 429) return null
  const ms = matrixRetryAfterMs(error)
  return ms === null ? 60 : Math.ceil(ms / 1000)
}

/** Ends a session the app will not use: its device goes with it. */
export async function signOutCredentials(
  credentials: MatrixCredentials
): Promise<void> {
  await fetch(`${credentials.homeserverUrl}/_matrix/client/v3/logout`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${credentials.accessToken}`,
      'Content-Type': 'application/json'
    },
    body: '{}',
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
  })
}
