import { createClient } from 'matrix-js-sdk'

/**
 * Where the device id of a homeserver lives: it is public, unlike the access
 * token, and a device only exists on the homeserver that made it.
 */
export function deviceIdStorageKey(homeserverUrl: string): string {
  return `twake-chat.matrix.device-id:${homeserverUrl}`
}

export interface MatrixCredentials {
  homeserverUrl: string
  userId: string
  deviceId: string
  /** Kept in memory only, like the OIDC tokens (twake-react-app §8). */
  accessToken: string
}

type DeviceIdStorage = Pick<Storage, 'getItem' | 'setItem'>

/**
 * Where to send the browser to sign in through the SSO of the homeserver
 * (Synapse delegates to the Twake identity provider). `idpId` picks the
 * provider when the homeserver has several.
 */
export function buildSsoLoginUrl(
  homeserverUrl: string,
  redirectUrl: string,
  idpId?: string
): string {
  return createClient({ baseUrl: homeserverUrl }).getSsoLoginUrl(
    redirectUrl,
    'sso',
    idpId
  )
}

/** The `loginToken` the homeserver put in the callback URL, or null. */
export function readLoginToken(callbackUrl: URL): string | null {
  return callbackUrl.searchParams.get('loginToken')
}

/**
 * Exchanges the `loginToken` for a session. The device id of the previous
 * sign-in is asked again: a reload signs in silently, and a new device on
 * every reload would lose the end-to-end keys held by the crypto store and
 * ask the user to verify again. `deviceName` names a new device; the
 * homeserver keeps the name of a device it already has.
 */
export async function loginWithToken(
  homeserverUrl: string,
  loginToken: string,
  storage: DeviceIdStorage,
  deviceName?: string
): Promise<MatrixCredentials> {
  const knownDeviceId = storage.getItem(deviceIdStorageKey(homeserverUrl))
  const response = await createClient({ baseUrl: homeserverUrl }).loginRequest({
    type: 'm.login.token',
    token: loginToken,
    ...(knownDeviceId !== null && { device_id: knownDeviceId }),
    ...(deviceName !== undefined && { initial_device_display_name: deviceName })
  })
  storage.setItem(deviceIdStorageKey(homeserverUrl), response.device_id)
  return {
    homeserverUrl,
    userId: response.user_id,
    deviceId: response.device_id,
    accessToken: response.access_token
  }
}
