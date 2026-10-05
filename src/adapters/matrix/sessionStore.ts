import { type MatrixCredentials } from './matrixLogin'

type SessionStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

function storageKey(homeserverUrl: string): string {
  return `twake-chat.matrix.session:${homeserverUrl}`
}

function isCredentials(value: unknown): value is MatrixCredentials {
  if (typeof value !== 'object' || value === null) return false
  const record = value as Record<string, unknown>
  return ['homeserverUrl', 'userId', 'deviceId', 'accessToken'].every(
    key => typeof record[key] === 'string' && record[key] !== ''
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
      { headers: { Authorization: `Bearer ${credentials.accessToken}` } }
    )
    return response.ok
  } catch {
    // Offline: keep the session, the sync will retry
    return true
  }
}

/** Seconds to wait when the homeserver refused for too many requests. */
export function readRetryAfterSeconds(error: unknown): number | null {
  if (typeof error !== 'object' || error === null) return null
  const record = error as {
    httpStatus?: unknown
    data?: { retry_after_ms?: unknown }
  }
  if (record.httpStatus !== 429) return null
  const ms = record.data?.retry_after_ms
  return typeof ms === 'number' ? Math.ceil(ms / 1000) : 60
}
