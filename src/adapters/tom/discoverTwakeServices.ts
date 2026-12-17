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

const NO_SERVICE = JSON.stringify(parseTwakeServices(null))

export async function discoverTwakeServices(
  homeserverUrl: string,
  userId: string | null = null
): Promise<TwakeServices> {
  const serverName = userId?.slice(userId.indexOf(':') + 1)
  if (serverName) {
    const services = parseTwakeServices(
      await readWellKnown(`https://${serverName}`)
    )
    if (JSON.stringify(services) !== NO_SERVICE) return services
  }
  return parseTwakeServices(await readWellKnown(homeserverUrl))
}
