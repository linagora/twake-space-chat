// The same rule as `splitLinks` of ds/RichText/linkify.ts (ds/ may not import
// domain/, nor the reverse): `src/ui/webLinks.spec.ts` checks they agree.
// The end of a sentence is not the end of its link. `www.` alone is enough,
// when it starts a word.
const URL = /(?:https?:\/\/|(?<![\w@./-])www\.)[^\s<>"']*[^\s<>"'.,;:!?)\]]/g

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

/** What a browser opens for an address: `www.` gets its scheme. */
export const toHref = (url: string): string =>
  url.startsWith('www.') ? `https://${url}` : url
