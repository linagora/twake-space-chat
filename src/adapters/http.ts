export const REQUEST_TIMEOUT_MS = 15_000

export const wait = (ms: number): Promise<void> =>
  new Promise(resolve => setTimeout(resolve, ms))

export function retryAfterMs(header: string | null): number | null {
  const seconds = header?.trim() ?? ''
  return /^\d+$/.test(seconds) ? Number(seconds) * 1000 : null
}
