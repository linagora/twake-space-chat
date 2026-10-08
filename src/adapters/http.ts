/** How long an adapter waits for a server before it gives up. */
export const REQUEST_TIMEOUT_MS = 15_000

export const wait = (ms: number): Promise<void> =>
  new Promise(resolve => setTimeout(resolve, ms))

/**
 * The Retry-After header (in seconds) in milliseconds; null without one or
 * when it is a date. Each caller applies its own default and ceiling.
 */
export function retryAfterMs(header: string | null): number | null {
  const seconds = header?.trim() ?? ''
  return /^\d+$/.test(seconds) ? Number(seconds) * 1000 : null
}
