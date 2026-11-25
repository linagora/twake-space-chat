export type TextPart =
  | string
  | { href: string; text: string }
  | { phone: string }
  | { email: string }

// The end of a sentence is not the end of its link. `www.` alone is enough,
// when it starts a word, and so is a bare domain whose ending is a known one
// (facebook.com, linagora.com/path), as Slack and WhatsApp do.
// ponytail: a short list of endings, not the public suffix list (tldts, 41 kB
// gzipped). Endings that are also file extensions (md, sh, py, rs, pl, so,
// zip, mov) stay out, so that README.md or run.sh is no link. A sentence
// glued to the next one (« yes.No ») links too, as in Slack. After « : » it is
// the server of a Matrix id (@bob:linagora.com), no link.
const TLD =
  'com|org|net|edu|gov|int|info|biz|io|app|dev|ai|co|me|tv|fm|ly|gg|xyz|' +
  'online|site|tech|cloud|shop|store|blog|news|social|chat|space|' +
  'fr|be|ch|ca|lu|mc|de|at|nl|uk|ie|es|pt|it|eu|se|no|dk|fi|is|cz|gr|ro|' +
  'us|br|ar|mx|jp|cn|kr|in|au|nz|ru|ua|vn|sg|tn|ma|dz|sn|ci|cm'
const SERVER = '(?:localhost|[a-z0-9-]+(?:\\.[a-z0-9-]+)+)(?::\\d+)?'
const URL = new RegExp(
  `(?:https?://|(?<![\\w@./-])www\\.)[^\\s<>"']*[^\\s<>"'.,;:!?)\\]]` +
    `|(?<![\\w@./:-])(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\\.)+(?:${TLD})` +
    `(?![\\w@-]|\\.[\\w-])(?:[/?#](?:[^\\s<>"']*[^\\s<>"'.,;:!?)\\]])?)?` +
    // An e-mail (bob@linagora.com), whatever its ending: the @ is the signal
    // (D795). Never a Matrix id: its server comes after a « : »
    `|(?<email>(?<![\\w.+%/-])[\\w.+%-]+@(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\\.)+[a-z]{2,}(?![\\w@-]|\\.[\\w-]))` +
    // The address of a Matrix room (#general:linagora.com), opened in the app
    `|(?<![\\w#&/])#[\\w.=-]+:${SERVER}` +
    // A Matrix user id (@work:twake.app), no e-mail (bob@linagora.com)
    `|(?<![\\w@#&/.])@[\\w.=/+-]+:${SERVER}`,
  'gi'
)

// International (+33 1 23 45 67 89, +1 (415) 555-0100) and French (01 23 45 67 89,
// 06.12.34.56.78) numbers, alone: never glued to a letter, a digit or a « + »
const PHONE =
  /(?<![\w+])(?:\+\d{1,3}(?:[ .-]?\(?\d{1,4}\)?){2,5}|0[1-9](?:[ .-]?\d{2}){4})(?![\w+])/g

// ponytail: 7 to 15 digits (E.164), the rest is a date, a price or an id
const isPhone = (text: string): boolean => {
  const digits = text.replace(/\D/g, '').length
  return digits >= 7 && digits <= 15
}

/** Cuts a plain text at its phone numbers. */
function splitPhones(text: string): TextPart[] {
  const parts: TextPart[] = []
  let end = 0
  for (const match of text.matchAll(PHONE)) {
    const phone = match[0].trim()
    if (!isPhone(phone)) continue
    if (match.index > end) parts.push(text.slice(end, match.index))
    parts.push({ phone })
    end = match.index + match[0].length
  }
  if (end < text.length) parts.push(text.slice(end))
  return parts
}

/** What a link opens: a Matrix id at matrix.to, a bare domain in https. */
const hrefOf = (url: string): string =>
  /^[#@]/.test(url)
    ? `https://matrix.to/#/${url}`
    : /^https?:\/\//i.test(url)
      ? url
      : `https://${url}`

/**
 * Cuts a plain text at its web addresses, e-mail addresses and phone numbers, so that they are
 * drawn as links. A number inside an address stays in it.
 */
export function splitLinks(text: string): TextPart[] {
  const parts: TextPart[] = []
  let end = 0
  for (const match of text.matchAll(URL)) {
    if (match.index < end) continue
    let url = match[0]
    // A closing parenthesis belongs to the address when it closes one in it
    let next = match.index + url.length
    while (
      text[next] === ')' &&
      url.split('(').length > url.split(')').length
    ) {
      url += ')'
      next++
    }
    if (match.index > end)
      parts.push(...splitPhones(text.slice(end, match.index)))
    parts.push(
      match.groups?.email ? { email: url } : { href: hrefOf(url), text: url }
    )
    end = match.index + url.length
  }
  if (end < text.length) parts.push(...splitPhones(text.slice(end)))
  return parts
}
