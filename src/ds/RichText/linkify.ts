export type TextPart = string | { href: string; text: string }

// The end of a sentence is not the end of its link. `www.` alone is enough,
// when it starts a word.
const URL = /(?:https?:\/\/|(?<![\w@./-])www\.)[^\s<>"']*[^\s<>"'.,;:!?)\]]/g

/** Cuts a plain text at its web addresses, so that they are drawn as links. */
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
    if (match.index > end) parts.push(text.slice(end, match.index))
    parts.push({
      href: url.startsWith('www.') ? `https://${url}` : url,
      text: url
    })
    end = match.index + url.length
  }
  if (end < text.length) parts.push(text.slice(end))
  return parts
}
