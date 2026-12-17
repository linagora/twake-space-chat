export function matrixRetryAfterMs(error: unknown): number | null {
  const data = (error as { data?: { retry_after_ms?: unknown } } | null)?.data
  const ms = data?.retry_after_ms
  return typeof ms === 'number' && Number.isFinite(ms) ? ms : null
}
