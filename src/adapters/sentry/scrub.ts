import type { Breadcrumb } from '@sentry/react'

const SECRETS =
  /(\b(?:loginToken|access_token|code|state|id_token)=)[^&#\s]*|!(?:[^\s/:?#&]+)(?::[^\s/?#&]+)?|(?:@|%40)[^\s/?#&]+|(?:\$|%24)[A-Za-z0-9_+%-]{10,}/g

export function scrubUrl(url: string): string {
  return url.replace(SECRETS, (match, key: string | undefined) =>
    key ? `${key}[redacted]` : '[id]'
  )
}

const UI_NAMES = /\[(?:aria-label|title|alt|name)=".*?"\](?=\[| > |$)/g

const scrubUi = <T extends { category?: string; message?: string }>(b: T): T =>
  b.category?.startsWith('ui.') && b.message
    ? { ...b, message: b.message.replace(UI_NAMES, '') }
    : b

export function scrubBreadcrumb(input: Breadcrumb): Breadcrumb | null {
  if (input.category === 'console') return null
  const crumb = scrubUi(input)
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
  breadcrumbs?: { category?: string; message?: string }[]
  request?: { url?: string; headers?: Record<string, string> }
}

const scrubField = <T extends object>(o: T, key: keyof T & string): T =>
  typeof o[key] === 'string' ? { ...o, [key]: scrubUrl(o[key]) } : o

export function scrubEvent<E extends Texts>(event: E): E {
  const { exception, breadcrumbs, request } = event
  const out = { ...scrubField(event, 'message') }
  if (exception?.values)
    out.exception = {
      ...exception,
      values: exception.values.map(v => scrubField(v, 'value'))
    }
  if (breadcrumbs)
    out.breadcrumbs = breadcrumbs.map(b => scrubField(scrubUi(b), 'message'))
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
