const EXCERPT_MAX = 500

export interface MailShare {
  subject: string
  from: { name: string | null; email: string }
  date: string
  excerpt: string
  mailUrl: string
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null

function textOr(value: unknown, fallback: string | null): string | null {
  if (value === undefined || value === null) return fallback
  return typeof value === 'string' ? value : null
}

function webUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null
  try {
    const url = new URL(value)
    return url.protocol === 'https:' || url.protocol === 'http:'
      ? url.href
      : null
  } catch {
    return null
  }
}

function sender(value: unknown): MailShare['from'] | null {
  if (!isRecord(value)) return null
  const { email } = value
  if (typeof email !== 'string' || !/^[^@\s]+@[^@\s]+$/.test(email)) return null
  const name = (textOr(value.name, '') ?? '').trim()
  return { name: name === '' ? null : name, email }
}

export function parseMailShare(data: unknown): MailShare | null {
  if (!isRecord(data)) return null
  const from = sender(data.from)
  const subject = textOr(data.subject, '')
  const excerpt = textOr(data.excerpt, '')
  const mailUrl = webUrl(data.mailUrl)
  const { date } = data
  if (
    !from ||
    subject === null ||
    excerpt === null ||
    mailUrl === null ||
    typeof date !== 'string' ||
    Number.isNaN(new Date(date).getTime())
  ) {
    return null
  }
  return {
    subject,
    from,
    date,
    excerpt: excerpt.slice(0, EXCERPT_MAX),
    mailUrl
  }
}

function plain(text: string): string {
  return text
    .replace(/[*~<]/g, '$& ')
    .replace(/(^|[^\w])_/g, '$& ')
    .replace(/\]\(/g, '] (')
}

const quoted = (lines: readonly string[]): string[] =>
  lines.map(line => (line === '' ? '>' : `> ${line}`))

const linkTo = (url: string): string =>
  `[Open in Mail](${url.replace(/\(/g, '%28').replace(/\)/g, '%29')})`

export function mailShareText(share: MailShare, comment: string): string {
  const day = new Date(share.date).toISOString().slice(0, 10)
  const oneLine = (text: string): string => text.replace(/\s+/g, ' ').trim()
  const subject = oneLine(share.subject)
  const excerpt = share.excerpt.trim()
  const lines = [
    `${oneLine(share.from.name ?? share.from.email)} · ${day}`,
    ...(subject ? [subject] : []),
    ...(excerpt ? ['', ...excerpt.split(/\r\n?|\n/)] : []),
    ''
  ].map(plain)
  const quote = quoted([...lines, linkTo(share.mailUrl)]).join('\n')
  const intro = comment.trim()
  return intro ? `${intro}\n\n${quote}` : quote
}
