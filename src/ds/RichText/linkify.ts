export type TextPart = string | { href: string }

// The end of a sentence is not the end of its link
const URL = /https?:\/\/[^\s<>"']*[^\s<>"'.,;:!?)\]]/g

/** Cuts a plain text at its web addresses, so that they are drawn as links. */
export function splitLinks(text: string): TextPart[] {
  const parts: TextPart[] = []
  let end = 0
  for (const match of text.matchAll(URL)) {
    if (match.index > end) parts.push(text.slice(end, match.index))
    parts.push({ href: match[0] })
    end = match.index + match[0].length
  }
  if (end < text.length) parts.push(text.slice(end))
  return parts
}
