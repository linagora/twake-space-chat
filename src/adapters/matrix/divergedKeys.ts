import { Method, type MatrixClient } from 'matrix-js-sdk'

import { type Diagnostics } from '@/application/ports/Diagnostics'

import { takeOwnKeys, type PublishedKeys } from './earlyAnswers'

function keyOf(
  published: PublishedKeys | null,
  userId: string,
  deviceId: string
): string | undefined {
  const device = published?.device_keys?.[userId]?.[deviceId]
  return device?.keys?.[`ed25519:${deviceId}`]
}

export async function hasDivergedKeys(
  client: MatrixClient,
  diagnostics?: Diagnostics
): Promise<boolean> {
  const userId = client.getUserId()
  const deviceId = client.getDeviceId()
  const own = await client.getCrypto()?.getOwnDeviceKeys()
  if (!userId || !deviceId || !own) return false
  // An answer from before the store was open may only confirm the keys: a
  // device is never judged diverged, nor unpublished, on it.
  const early = await takeOwnKeys(client.getAccessToken() ?? '')
  if (keyOf(early, userId, deviceId) === own.ed25519) return false
  const published = await client.http
    .authedRequest<PublishedKeys>(Method.Post, '/keys/query', undefined, {
      device_keys: { [userId]: [deviceId] }
    })
    .catch((error: unknown) => {
      diagnostics?.report(error, { area: 'sdk', operation: 'keys-query' })
      return null
    })
  const key = keyOf(published, userId, deviceId)
  return key !== undefined && key !== own.ed25519
}
