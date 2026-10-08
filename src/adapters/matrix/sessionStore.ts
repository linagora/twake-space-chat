import { REQUEST_TIMEOUT_MS } from '@/adapters/http'
import { isRecord } from '@/domain/json'

import { type MatrixCredentials } from './matrixLogin'
import { matrixRetryAfterMs } from './retryAfter'

type SessionStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

function storageKey(homeserverUrl: string): string {
  return `twake-chat.matrix.session:${homeserverUrl}`
}

function isCredentials(value: unknown): value is MatrixCredentials {
  return (
    isRecord(value) &&
    ['homeserverUrl', 'userId', 'deviceId', 'accessToken'].every(
      key => typeof value[key] === 'string' && value[key] !== ''
    )
  )
}

/**
 * The Matrix session of this tab, kept so that a reload does not sign in
 * again: Synapse limits sign-ins per account (429). `sessionStorage` only:
 * it dies with the tab (DECISION.md D16).
 */
export function readStoredSession(
  storage: SessionStorage,
  homeserverUrl: string
): MatrixCredentials | null {
  try {
    const value: unknown = JSON.parse(
      storage.getItem(storageKey(homeserverUrl)) ?? 'null'
    )
    return isCredentials(value) && value.homeserverUrl === homeserverUrl
      ? value
      : null
  } catch {
    return null
  }
}

export function storeSession(
  storage: SessionStorage,
  credentials: MatrixCredentials
): void {
  storage.setItem(
    storageKey(credentials.homeserverUrl),
    JSON.stringify(credentials)
  )
}

export function forgetSession(
  storage: SessionStorage,
  homeserverUrl: string
): void {
  storage.removeItem(storageKey(homeserverUrl))
}

/** Whether the homeserver still accepts the token (it may have expired). */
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
    return response.ok
  } catch {
    // Offline: keep the session, the sync will retry
    return true
  }
}

/** Seconds to wait when the homeserver refused for too many requests. */
export function readRetryAfterSeconds(error: unknown): number | null {
  if (!isRecord(error) || error.httpStatus !== 429) return null
  const ms = matrixRetryAfterMs(error)
  return ms === null ? 60 : Math.ceil(ms / 1000)
}
