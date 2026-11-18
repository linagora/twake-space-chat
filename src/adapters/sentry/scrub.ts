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

interface Texts {
  message?: string
  exception?: { values?: { value?: string }[] }
  breadcrumbs?: { message?: string }[]
  request?: { url?: string; headers?: Record<string, string> }
}

const scrubField = <T extends object>(o: T, key: keyof T & string): T =>
  typeof o[key] === 'string' ? { ...o, [key]: scrubUrl(o[key]) } : o

/** `beforeSend`: scrubs the URL, the Referer and the texts of an event. */
export function scrubEvent<E extends Texts>(event: E): E {
  const { exception, breadcrumbs, request } = event
  const out = { ...scrubField(event, 'message') }
  if (exception?.values)
    out.exception = {
      ...exception,
      values: exception.values.map(v => scrubField(v, 'value'))
    }
  if (breadcrumbs)
    out.breadcrumbs = breadcrumbs.map(b => scrubField(b, 'message'))
  if (request) {
    const scrubbed = scrubField(request, 'url')
    const headers = request.headers
    out.request = headers?.Referer
      ? {
          ...scrubbed,
          headers: { ...headers, Referer: scrubUrl(headers.Referer) }
        }
      : scrubbed
  }
  return out
}
