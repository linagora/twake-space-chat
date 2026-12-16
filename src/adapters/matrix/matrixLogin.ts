import { type LoginResponse, type MatrixClient } from 'matrix-js-sdk'

import { REQUEST_TIMEOUT_MS } from '@/adapters/http'

// The SDK is loaded when a sign-in needs it: the page does not run the
// client (the shared worker does), so it stays out of the first bundle.
// A homeserver that never answers the login fails it, so that the sign-in
// is offered again instead of the splash staying on (#1360)
async function sdkClient(homeserverUrl: string): Promise<MatrixClient> {
  const { createClient } = await import('matrix-js-sdk')
  return createClient({
    baseUrl: homeserverUrl,
    localTimeoutMs: REQUEST_TIMEOUT_MS
  })
}

/**
 * Where the device id of an account lives: it is public, unlike the access
 * token. One per account (its user id), as the end-to-end keys of a device
 * belong to one account (docs/multi-account-plan.md). Before multi-account
 * it was kept per homeserver: `readDeviceId` still reads that one.
 */
export function deviceIdStorageKey(account: string): string {
  return `twake-chat.matrix.device-id:${account}`
}

export interface MatrixCredentials {
  homeserverUrl: string
  userId: string
  deviceId: string
  /** Kept in memory only, like the OIDC tokens (twake-react-app §8). */
  accessToken: string
  /**
   * A bot account of the user, read only until they take over (D946): kept
   * with the session, never inferred again from the user id.
   */
  isSupervised?: boolean
}

type DeviceIdStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

// The account of a homeserver signed in last: its device is asked again
// when the sealed sessions are gone (the storage of IndexedDB evicted)
function lastAccountKey(homeserverUrl: string): string {
  return `twake-chat.matrix.last-account:${homeserverUrl}`
}

/** The account a sign-in is for, when the app knows it. */
export interface KnownAccount {
  homeserverUrl: string
  userId?: string | null
}

/**
 * The device of the previous sign-in of an account, to ask for again.
 * Without a user id, the one of the account of that homeserver signed in
 * last, or the device the homeserver had before multi-account.
 */
export function readDeviceId(
  storage: DeviceIdStorage,
  account: KnownAccount
): string | null {
  const userId =
    account.userId ?? storage.getItem(lastAccountKey(account.homeserverUrl))
  const own = userId ? storage.getItem(deviceIdStorageKey(userId)) : null
  return own ?? storage.getItem(deviceIdStorageKey(account.homeserverUrl))
}

/**
 * Keeps the device of a session for the next sign-in. The key of before
 * multi-account goes once it held this device: another account of the
 * homeserver may still need it.
 */
export function saveDeviceId(
  storage: DeviceIdStorage,
  credentials: MatrixCredentials
): void {
  storage.setItem(deviceIdStorageKey(credentials.userId), credentials.deviceId)
  storage.setItem(lastAccountKey(credentials.homeserverUrl), credentials.userId)
  removeOldKeyOf(storage, credentials.homeserverUrl, credentials.deviceId)
}

function removeOldKeyOf(
  storage: DeviceIdStorage,
  homeserverUrl: string,
  deviceId: string | null
): void {
  const oldKey = deviceIdStorageKey(homeserverUrl)
  if (deviceId !== null && storage.getItem(oldKey) === deviceId) {
    storage.removeItem(oldKey)
  }
}

/** The device is gone: the next sign-in of this account makes a new one. */
export function forgetDeviceId(
  storage: DeviceIdStorage,
  account: { homeserverUrl: string; userId: string }
): void {
  removeOldKeyOf(
    storage,
    account.homeserverUrl,
    storage.getItem(deviceIdStorageKey(account.userId))
  )
  storage.removeItem(deviceIdStorageKey(account.userId))
  if (
    storage.getItem(lastAccountKey(account.homeserverUrl)) === account.userId
  ) {
    storage.removeItem(lastAccountKey(account.homeserverUrl))
  }
}

export interface LoginOptions {
  /**
   * The device of the previous sign-in, asked again: a reload signs in
   * silently, and a new device on every reload would lose the end-to-end keys
   * held by the crypto store and ask the user to verify again.
   */
  deviceId?: string | null
  /** Names a new device; the homeserver keeps the name of one it has. */
  deviceName?: string
}

/**
 * Where to send the browser to sign in through the SSO of the homeserver.
 * `idpId` picks the provider when the homeserver has several.
 */
export function buildSsoLoginUrl(
  homeserverUrl: string,
  redirectUrl: string,
  idpId?: string
): string {
  const path = `/_matrix/client/v3/login/sso/redirect${idpId ? `/${idpId}` : ''}`
  const url = new URL(homeserverUrl.replace(/\/+$/, '') + path)
  url.searchParams.set('redirectUrl', redirectUrl)
  return url.href
}

/** The `loginToken` the homeserver put in the callback URL, or null. */
export function readLoginToken(callbackUrl: URL): string | null {
  return callbackUrl.searchParams.get('loginToken')
}

function credentialsOf(
  homeserverUrl: string,
  response: LoginResponse
): MatrixCredentials {
  return {
    homeserverUrl,
    userId: response.user_id,
    deviceId: response.device_id,
    accessToken: response.access_token
  }
}

function deviceFields(options: LoginOptions): Record<string, string> {
  return {
    ...(options.deviceId && { device_id: options.deviceId }),
    ...(options.deviceName !== undefined && {
      initial_device_display_name: options.deviceName
    })
  }
}

/** Exchanges the `loginToken` of an SSO callback for a session (`m.login.token`). */
export async function loginWithToken(
  homeserverUrl: string,
  loginToken: string,
  options: LoginOptions = {}
): Promise<MatrixCredentials> {
  const response = await (
    await sdkClient(homeserverUrl)
  ).loginRequest({
    type: 'm.login.token',
    token: loginToken,
    ...deviceFields(options)
  })
  return credentialsOf(homeserverUrl, response)
}

/**
 * The session of `loginToken` at `homeserverUrl`, or null when that server
 * did not issue it (403). A login token does not say which server issued
 * it: the add-account flow asks the deployment and the server of every
 * account already here before handing a token to another server, so that a
 * bounce through their SSO never gives that server one of those accounts
 * (`refuseForeignLoginToken`, #1447;
 * docs/research/security-audit-multi-account-2026-10-26.md).
 * Any other answer throws: the caller must not hand the token on.
 */
export async function claimLoginToken(
  homeserverUrl: string,
  loginToken: string
): Promise<MatrixCredentials | null> {
  try {
    return await loginWithToken(homeserverUrl, loginToken)
  } catch (error) {
    const { MatrixError } = await import('matrix-js-sdk')
    if (error instanceof MatrixError && error.httpStatus === 403) return null
    throw error
  }
}

/**
 * Signs in with a user and a password (`m.login.password`), where the
 * homeserver offers it. `user` is a localpart or a full user id.
 */
export async function loginWithPassword(
  homeserverUrl: string,
  user: string,
  password: string,
  options: LoginOptions = {}
): Promise<MatrixCredentials> {
  const response = await (
    await sdkClient(homeserverUrl)
  ).loginRequest({
    type: 'm.login.password',
    identifier: { type: 'm.id.user', user },
    password,
    ...deviceFields(options)
  })
  return credentialsOf(homeserverUrl, response)
}
