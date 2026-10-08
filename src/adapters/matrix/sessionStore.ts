import { type MatrixCredentials } from './matrixLogin'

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
