export type TextPart =
  | string
  | { href: string; text: string }
  | { phone: string }
  | { email: string }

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
    `|(?<email>(?<![\\w.+%/-])[\\w.+%-]+@(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\\.)+[a-z]{2,}(?![\\w@-]|\\.[\\w-]))` +
    `|(?<![\\w#&/])#[\\w.=-]+:${SERVER}` +
    `|(?<![\\w@#&/.])@[\\w.=/+-]+:${SERVER}`,
  'gi'
)

const PHONE =
  /(?<![\w+])(?:\+\d{1,3}(?:[ .-]?\(?\d{1,4}\)?){2,5}|0[1-9](?:[ .-]?\d{2}){4})(?![\w+])/g

const isPhone = (text: string): boolean => {
  const digits = text.replace(/\D/g, '').length
  return digits >= 7 && digits <= 15
}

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

const hrefOf = (url: string): string =>
  /^[#@]/.test(url)
    ? `https://matrix.to/#/${url}`
    : /^https?:\/\//i.test(url)
      ? url
      : `https://${url}`

export function splitLinks(text: string): TextPart[] {
  const parts: TextPart[] = []
  let end = 0
  for (const match of text.matchAll(URL)) {
    if (match.index < end) continue
    let url = match[0]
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
