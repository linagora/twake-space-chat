import { parseTomConfiguration, type TomConfiguration } from '@/domain/tom'

const DISCOVERY_TIMEOUT_MS = 10_000

/**
 * Asks the homeserver where the ToM server is. Matrix must keep working
 * without ToM (twake-on-matrix does the same): any failure is « no ToM ».
 */
export async function discoverTomConfiguration(
  homeserverUrl: string
): Promise<TomConfiguration | null> {
  try {
    const response = await fetch(
      new URL('/.well-known/matrix/client', homeserverUrl),
      { signal: AbortSignal.timeout(DISCOVERY_TIMEOUT_MS) }
    )
    if (!response.ok) return null
    return parseTomConfiguration(await response.json())
  } catch {
    return null
  }
}
