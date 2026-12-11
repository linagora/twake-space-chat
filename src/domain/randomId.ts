/**
 * A random UUID v4 (RFC 9562), as `crypto.randomUUID` gives, which is missing
 * in Safari before 15.4 (Sentry, staging-b2c, 2026-12-11) and outside a
 * secure context; `getRandomValues` is there in every browser.
 */
export const randomId = (): string => {
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x40 // version 4
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80 // variant 10
  const h = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join(
    ''
  )
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`
}
