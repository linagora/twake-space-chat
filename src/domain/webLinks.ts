const TLD =
  'com|org|net|edu|gov|int|info|biz|io|app|dev|ai|co|me|tv|fm|ly|gg|xyz|' +
  'online|site|tech|cloud|shop|store|blog|news|social|chat|space|' +
  'fr|be|ch|ca|lu|mc|de|at|nl|uk|ie|es|pt|it|eu|se|no|dk|fi|is|cz|gr|ro|' +
  'us|br|ar|mx|jp|cn|kr|in|au|nz|ru|ua|vn|sg|tn|ma|dz|sn|ci|cm'
const URL = new RegExp(
  `(?:https?://|(?<![\\w@./-])www\\.)[^\\s<>"']*[^\\s<>"'.,;:!?)\\]]` +
    `|(?<![\\w@./:-])(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\\.)+(?:${TLD})` +
    `(?![\\w@-]|\\.[\\w-])(?:[/?#](?:[^\\s<>"']*[^\\s<>"'.,;:!?)\\]])?)?`,
  'gi'
)

export function findWebLinks(text: string): { index: number; url: string }[] {
  const found: { index: number; url: string }[] = []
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
    found.push({ index: match.index, url })
    end = match.index + url.length
  }
  return found
}

export const toHref = (url: string): string =>
  /^https?:\/\//i.test(url) ? url : `https://${url}`
