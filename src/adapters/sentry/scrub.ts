import type { Breadcrumb } from '@sentry/react'

const SECRETS =
  /((?:loginToken|access_token)=)[^&#\s]*|!(?:[^\s/:?#&]+)(?::[^\s/?#&]+)?|(?:@|%40)[^\s/?#&]+|(?:\$|%24)[A-Za-z0-9_+%-]{10,}/g

/** Hides the Matrix ids and the tokens of an URL (D40). */
export function scrubUrl(url: string): string {
  return url.replace(SECRETS, (match, key: string | undefined) =>
    key ? `${key}[redacted]` : '[id]'
  )
}

/** `beforeBreadcrumb`: no console, no Matrix id or token in the URLs. */
export function scrubBreadcrumb(crumb: Breadcrumb): Breadcrumb | null {
  if (crumb.category === 'console') return null
  const data = crumb.data
  if (!data) return crumb
  const scrubbed = { ...data }
  for (const key of ['url', 'from', 'to']) {
    const value: unknown = scrubbed[key]
    if (typeof value === 'string') scrubbed[key] = scrubUrl(value)
  }
  return { ...crumb, data: scrubbed }
}

/** `beforeSend`: scrubs the URL of the request of an event. */
export function scrubEvent<E extends { request?: { url?: string } }>(
  event: E
): E {
  const url = event.request?.url
  if (!url) return event
  return { ...event, request: { ...event.request, url: scrubUrl(url) } }
}
