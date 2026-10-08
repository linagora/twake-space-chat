import { type TwakeServices } from '@/domain/twakeServices'

import { parseTwakeServices } from './parseTwakeServices'

const DISCOVERY_TIMEOUT_MS = 10_000

/**
 * Asks the homeserver which Twake services surround it. Matrix must keep
 * working without them: a homeserver that does not answer gives no service.
 */
export async function discoverTwakeServices(
  homeserverUrl: string
): Promise<TwakeServices> {
  try {
    const response = await fetch(
      new URL('/.well-known/matrix/client', homeserverUrl),
      { signal: AbortSignal.timeout(DISCOVERY_TIMEOUT_MS) }
    )
    return parseTwakeServices(response.ok ? await response.json() : null)
  } catch {
    return parseTwakeServices(null)
  }
}
