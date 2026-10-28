import {
  isEveryoneMention,
  isRoomMention,
  type Mention
} from '@/domain/mention'
import { roomPermalink, userPermalink } from '@/domain/permalink'

import { escapeHtml, markdownToHtml } from './markdown'

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/**
 * The content of a text message (spec v1.7+): `m.mentions` always, so that
 * servers never guess mentions from the body; with Markdown or mentions, a
 * formatted body where each name is a matrix.to link, which clients show as
 * a pill. The body keeps the text as typed.
 */
export function buildTextContent(
  text: string,
  mentions: readonly Mention[],
  /** An action of the sender (`/me`). */
  isEmote = false
): Record<string, unknown> {
  // « @room » notifies everyone and stays text; a linked room notifies nobody
  const isForEveryone = mentions.some(isEveryoneMention)
  const linked = mentions.filter(mention => !isEveryoneMention(mention))
  const people = linked.filter(mention => !isRoomMention(mention))
  const content: Record<string, unknown> = {
    msgtype: isEmote ? 'm.emote' : 'm.text',
    body: text,
    'm.mentions': {
      ...(people.length > 0
        ? { user_ids: people.map(mention => mention.userId) }
        : {}),
      ...(isForEveryone ? { room: true } : {})
    }
  }
  const markdown = markdownToHtml(text)
  if (linked.length === 0 && markdown === null) return content
  const formatted = markdown ?? escapeHtml(text).replace(/\n/g, '<br>')
  if (linked.length === 0) {
    return {
      ...content,
      format: 'org.matrix.custom.html',
      formatted_body: formatted
    }
  }

  const byName = new Map(
    linked.map(mention => [escapeHtml(mention.name), mention.userId])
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
  // ponytail: names are linked in the HTML, code and links included
  const html = formatted.replace(pattern, name => {
    const userId = byName.get(name) ?? ''
    const href = isRoomMention({ userId, name })
      ? roomPermalink(userId)
      : userPermalink(userId)
    return `<a href="${href}">${name}</a>`
  })
  return {
    ...content,
    format: 'org.matrix.custom.html',
    formatted_body: html
  }
}

/**
 * A reply mentions the author of the message it answers (spec, rich
 * replies), unless that is the sender: without it, clients that read
 * `m.mentions` never tell that author.
 */
export function mentionRepliedAuthor(
  content: Record<string, unknown>,
  authorId: string | null | undefined,
  ownUserId: string | null
): Record<string, unknown> {
  if (!authorId || authorId === ownUserId) return content
  const mentions = (content['m.mentions'] ?? {}) as { user_ids?: string[] }
  const userIds = mentions.user_ids ?? []
  return {
    ...content,
    'm.mentions': {
      ...mentions,
      user_ids: userIds.includes(authorId) ? userIds : [...userIds, authorId]
    }
  }
}
