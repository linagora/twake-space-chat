/** The most of a quoted message a screen reader reads before the message. */
const QUOTE_LENGTH = 80

/**
 * What a screen reader says on reaching a message: the author, the text (or
 * the file, or the notice), the time, the read state, and for a reply the
 * message it answers (author and a short start of its text).
 */
export function messageLabel(parts: {
  author: string
  body: string
  time: string
  status?: string | null
  quote?: string | null
}): string {
  return [parts.author, parts.body, parts.time, parts.status, parts.quote]
    .filter(Boolean)
    .join(', ')
}

/** A quoted text cut to a few words. */
export function shortQuote(text: string): string {
  const flat = text.replace(/\s+/g, ' ').trim()
  return flat.length > QUOTE_LENGTH ? `${flat.slice(0, QUOTE_LENGTH)}…` : flat
}
