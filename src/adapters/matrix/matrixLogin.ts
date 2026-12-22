import { type LoginResponse } from 'matrix-js-sdk'

import { REQUEST_TIMEOUT_MS } from '@/adapters/http'
import { expected } from '@/domain/expected'
import { isRecord } from '@/domain/json'

interface LoginErrorBody {
  errcode?: string
  retry_after_ms?: number
}

// The fields of MatrixError that readRetryAfterSeconds and accountErrorKey read
class LoginError extends Error {
  readonly errcode: string | undefined

  constructor(
    readonly httpStatus: number,
    readonly data: LoginErrorBody
  ) {
    super(data.errcode ?? String(httpStatus))
    this.errcode = data.errcode
  }
}

const SESSION_FIELDS = ['user_id', 'device_id', 'access_token']

function isLoginResponse(value: unknown): value is LoginResponse {
  return (
    isRecord(value) &&
    SESSION_FIELDS.every(k => typeof value[k] === 'string' && value[k] !== '')
  )
}

// A fetch rather than matrix-js-sdk: the page would evaluate the whole library
// for this one request on every first sign-in (#1802)
async function login(
  homeserverUrl: string,
  body: Record<string, unknown>
): Promise<LoginResponse> {
  const response = await fetch(
    `${homeserverUrl.replace(/\/+$/, '')}/_matrix/client/v3/login`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
    }
  )
  if (!response.ok) {
    const json: unknown = await response
      .json()
      .catch(expected('a proxy answers an error page, not JSON', {}))
    throw new LoginError(response.status, isRecord(json) ? json : {})
  }
  const json: unknown = await response.json()
  if (!isLoginResponse(json)) throw new Error('login_response_invalid')
  return json
}

export function deviceIdStorageKey(account: string): string {
  return `twake-chat.matrix.device-id:${account}`
}

export interface MatrixCredentials {
  homeserverUrl: string
  userId: string
  deviceId: string
  accessToken: string
  isSupervised?: boolean
}

type DeviceIdStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

function lastAccountKey(homeserverUrl: string): string {
  return `twake-chat.matrix.last-account:${homeserverUrl}`
}

export interface KnownAccount {
  homeserverUrl: string
  userId?: string | null
}

export function readDeviceId(
  storage: DeviceIdStorage,
  account: KnownAccount
): string | null {
  const userId =
    account.userId ?? storage.getItem(lastAccountKey(account.homeserverUrl))
  const own = userId ? storage.getItem(deviceIdStorageKey(userId)) : null
  return own ?? storage.getItem(deviceIdStorageKey(account.homeserverUrl))
}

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
  deviceId?: string | null
  deviceName?: string
}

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

export async function loginWithToken(
  homeserverUrl: string,
  loginToken: string,
  options: LoginOptions = {}
): Promise<MatrixCredentials> {
  const response = await login(homeserverUrl, {
    type: 'm.login.token',
    token: loginToken,
    ...deviceFields(options)
  })
  return credentialsOf(homeserverUrl, response)
}

export async function claimLoginToken(
  homeserverUrl: string,
  loginToken: string
): Promise<MatrixCredentials | null> {
  try {
    return await loginWithToken(homeserverUrl, loginToken)
  } catch (error) {
    // A 403 that is no Matrix answer (a proxy's page) says nothing of the token
    if (
      error instanceof LoginError &&
      error.httpStatus === 403 &&
      error.errcode
    ) {
      return null
    }
    throw error
  }
}

export async function loginWithPassword(
  homeserverUrl: string,
  user: string,
  password: string,
  options: LoginOptions = {}
): Promise<MatrixCredentials> {
  const response = await login(homeserverUrl, {
    type: 'm.login.password',
    identifier: { type: 'm.id.user', user },
    password,
    ...deviceFields(options)
  })
  return credentialsOf(homeserverUrl, response)
}
