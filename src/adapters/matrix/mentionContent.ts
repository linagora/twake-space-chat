import { type Mention } from '@/domain/mention'

const HTML_ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;'
}

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, char => HTML_ESCAPES[char] ?? char)
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/**
 * The content of a text message (spec v1.7+): `m.mentions` always, so that
 * servers never guess mentions from the body; with mentions, a formatted body
 * where each name is a matrix.to link, which clients show as a pill.
 */
export function buildTextContent(
  text: string,
  mentions: readonly Mention[]
): Record<string, unknown> {
  const content: Record<string, unknown> = {
    msgtype: 'm.text',
    body: text,
    'm.mentions':
      mentions.length > 0
        ? { user_ids: mentions.map(mention => mention.userId) }
        : {}
  }
  if (mentions.length === 0) return content

  const byName = new Map(
    mentions.map(mention => [escapeHtml(mention.name), mention.userId])
  )
  // Longest names first, in one pass: « Jean Lepierre » is not linked as
  // « Jean » followed by text
  const pattern = new RegExp(
    [...byName.keys()]
      .sort((a, b) => b.length - a.length)
      .map(escapeRegExp)
      .join('|'),
    'g'
  )
  const html = escapeHtml(text)
    .replace(pattern, name => {
      const userId = byName.get(name) ?? ''
      return `<a href="https://matrix.to/#/${encodeURIComponent(userId)}">${name}</a>`
    })
    .replace(/\n/g, '<br>')
  return {
    ...content,
    format: 'org.matrix.custom.html',
    formatted_body: html
  }
}
