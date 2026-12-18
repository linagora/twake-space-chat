const QUOTE_LENGTH = 80

export function messageLabel(parts: {
  author: string
  shield?: string | null
  forwarded?: string | null
  body: string
  time: string
  status?: string | null
  quote?: string | null
}): string {
  return [
    parts.author,
    parts.shield,
    parts.forwarded,
    parts.body,
    parts.time,
    parts.status,
    parts.quote
  ]
    .filter(Boolean)
    .join(', ')
}

export function shortQuote(text: string): string {
  const flat = text.replace(/\s+/g, ' ').trim()
  return flat.length > QUOTE_LENGTH ? `${flat.slice(0, QUOTE_LENGTH)}…` : flat
}
