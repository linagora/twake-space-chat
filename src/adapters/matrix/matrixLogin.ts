import { type LoginResponse, type MatrixClient } from 'matrix-js-sdk'

import { REQUEST_TIMEOUT_MS } from '@/adapters/http'

async function sdkClient(homeserverUrl: string): Promise<MatrixClient> {
  const { createClient } = await import('matrix-js-sdk')
  return createClient({
    baseUrl: homeserverUrl,
    localTimeoutMs: REQUEST_TIMEOUT_MS
  })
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
  const response = await (
    await sdkClient(homeserverUrl)
  ).loginRequest({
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
    const { MatrixError } = await import('matrix-js-sdk')
    if (error instanceof MatrixError && error.httpStatus === 403) return null
    throw error
  }
}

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
