/**
 * An e-mail that Twake Mail shares in Chat (cozy intent SHARE on
 * `io.cozy.mails`, contract C4): what it sends, and the message Chat posts
 * for it. Everything in it comes from an e-mail, so it is never trusted:
 * `parseMailShare` refuses what is not of the shape, `mailShareText` gives
 * the mail no formatting of its own.
 */

/** The longest excerpt Chat keeps: the contract with Twake Mail. */
const EXCERPT_MAX = 500

export interface MailShare {
  subject: string
  from: { name: string | null; email: string }
  /** ISO 8601. */
  date: string
  excerpt: string
  /** A web page of Twake Mail (http or https). */
  mailUrl: string
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null

/** Text, or `fallback` when absent; null when it is there and is no text. */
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

/**
 * What Twake Mail sent, or null when it is not an e-mail of the contract
 * (`{ subject, from: { name?, email }, date, excerpt, mailUrl }`): never
 * throws. The excerpt is cut at 500 characters.
 */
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

/**
 * A hair space (a space for the Markdown of Chat, nearly invisible) after
 * what would open a mark, so that an e-mail never bolds, italicises, strikes
 * or links: `**`, `*`, `~~`, `_`, `<u>` and the `](` of a link. Whitespace
 * stays whitespace: one line, as the quote needs.
 */
function plain(text: string): string {
  return text
    .replace(/[*~<]/g, '$& ')
    .replace(/(^|[^\w])_/g, '$& ')
    .replace(/\]\(/g, '] (')
}

/** Each line in the quote, the empty ones too: one block from end to end. */
const quoted = (lines: readonly string[]): string[] =>
  lines.map(line => (line === '' ? '>' : `> ${line}`))

/** The link of « Open in Mail »: its brackets and parentheses cannot end it. */
const linkTo = (url: string): string =>
  `[Open in Mail](${url.replace(/\(/g, '%28').replace(/\)/g, '%29')})`

/**
 * The message Chat posts for a shared e-mail: the comment of the user when
 * there is one, a blank line, then the e-mail as a quote (sender, day,
 * subject, excerpt) ending on « Open in Mail ». Markdown for the composer
 * pipeline: only that link is one, nothing of the e-mail is formatted.
 */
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
