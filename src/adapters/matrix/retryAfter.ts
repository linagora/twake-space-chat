/**
 * The `retry_after_ms` of a rate-limit answer of the homeserver
 * (`M_LIMIT_EXCEEDED`), or null when the error carries none. Each caller
 * applies its own default and ceiling.
 */
export function matrixRetryAfterMs(error: unknown): number | null {
  const data = (error as { data?: { retry_after_ms?: unknown } } | null)?.data
  const ms = data?.retry_after_ms
  return typeof ms === 'number' && Number.isFinite(ms) ? ms : null
}
