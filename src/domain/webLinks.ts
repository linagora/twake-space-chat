// The same rule as `splitLinks` of ds/RichText/linkify.ts (ds/ may not import
// domain/, nor the reverse): `src/ui/webLinks.spec.ts` checks they agree.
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
const URL = new RegExp(
  `(?:https?://|(?<![\\w@./-])www\\.)[^\\s<>"']*[^\\s<>"'.,;:!?)\\]]` +
    `|(?<![\\w@./:-])(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\\.)+(?:${TLD})` +
    `(?![\\w@-]|\\.[\\w-])(?:[/?#](?:[^\\s<>"']*[^\\s<>"'.,;:!?)\\]])?)?`,
  'gi'
)

/** The web addresses of a text, as written, with where each one starts. */
export function findWebLinks(text: string): { index: number; url: string }[] {
  const found: { index: number; url: string }[] = []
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
    found.push({ index: match.index, url })
    end = match.index + url.length
  }
  return found
}

/** What a browser opens for an address: `www.` or a bare domain gets https. */
export const toHref = (url: string): string =>
  /^https?:\/\//i.test(url) ? url : `https://${url}`
