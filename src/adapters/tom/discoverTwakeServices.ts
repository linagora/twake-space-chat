import { type TwakeServices } from '@/domain/twakeServices'

import { parseTwakeServices } from './parseTwakeServices'

const DISCOVERY_TIMEOUT_MS = 10_000

async function readWellKnown(origin: string): Promise<unknown> {
  try {
    const response = await fetch(
      new URL('/.well-known/matrix/client', origin),
      { signal: AbortSignal.timeout(DISCOVERY_TIMEOUT_MS) }
    )
    return response.ok ? await response.json() : null
  } catch {
    return null
  }
}

/**
 * Asks which Twake services surround the homeserver. The spec serves the
 * well-known on the server name, the part of the user id after « : »; a
 * deployment that serves it on the homeserver host only is read there.
 * Matrix must keep working without them: no answer gives no service.
 */
export async function discoverTwakeServices(
  homeserverUrl: string,
  userId: string | null = null
): Promise<TwakeServices> {
  const serverName = userId?.slice(userId.indexOf(':') + 1)
  const fromServerName = serverName
    ? await readWellKnown(`https://${serverName}`)
    : null
  return parseTwakeServices(
    fromServerName ?? (await readWellKnown(homeserverUrl))
  )
}
