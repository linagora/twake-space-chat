import {
  EVERYONE_MENTION,
  isEveryoneMention,
  keepPresentMentions,
  isRoomMention,
  type Mention
} from '@/domain/mention'
import { roomPermalink, userPermalink } from '@/domain/permalink'

import { escapeHtml, markdownToHtml } from './markdown'

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

const WORD = /[\p{L}\p{N}_]/u

/** A name to link, never glued to a word. */
function namePattern(name: string): string {
  const before = WORD.test(name.charAt(0)) ? '(?<![\\p{L}\\p{N}_])' : ''
  const after = WORD.test(name.charAt(name.length - 1))
    ? '(?![\\p{L}\\p{N}_])'
    : ''
  return before + escapeRegExp(name) + after
}

const permalinkOf = (userId: string, name: string): string =>
  isRoomMention({ userId, name })
    ? roomPermalink(userId)
    : userPermalink(userId)

/** How deep a tag leaves the text in a link or in code. */
function depthAfter(tag: string, depth: number): number {
  if (/^<(a|code|pre)[\s>]/.test(tag)) return depth + 1
  return /^<\/(a|code|pre)>/.test(tag) ? depth - 1 : depth
}

/** The formatted body with each name as a matrix.to link. */
function linkNames(formatted: string, linked: readonly Mention[]): string {
  const byName = new Map(
    linked.map(mention => [escapeHtml(mention.name), mention.userId])
  )
  // Longest names first, in one pass: « Jean Lepierre » is not linked as
  // « Jean » followed by text. A tag or a character reference is matched
  // whole and kept: a name is only linked in the text, never glued to a word.
  // ponytail: in text without spaces (Chinese, Japanese) a name glued to
  // other letters is not linked; positions from the composer if it matters
  const names = [...byName.keys()]
    .sort((a, b) => b.length - a.length)
    .map(namePattern)
    .join('|')
  const pattern = new RegExp(`(<[^>]*>)|${names}|&[#\\w]+;`, 'gu')
  // Not inside a link, nor in code: a link in a link is invalid HTML
  let inside = 0
  return formatted.replace(pattern, (match, tag?: string) => {
    if (tag !== undefined) {
      inside = depthAfter(tag, inside)
      return tag
    }
    const userId = byName.get(match)
    if (userId === undefined || inside > 0) return match
    return `<a href="${permalinkOf(userId, match)}">${match}</a>`
  })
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
  return {
    ...content,
    format: 'org.matrix.custom.html',
    formatted_body:
      linked.length === 0 ? formatted : linkNames(formatted, linked)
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

const UNESCAPED: Record<string, string> = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'"
}

const unescapeHtml = (html: string): string =>
  html.replace(
    /&(?:amp|lt|gt|quot|#39);/g,
    entity => UNESCAPED[entity] ?? entity
  )

const decoded = (text: string): string | null => {
  try {
    return decodeURIComponent(text)
    // eslint-disable-next-line no-restricted-syntax -- expected: a text that is no percent-encoding, as « 100% »
  } catch {
    return null
  }
}

/** The mention a matrix.to link holds; a pasted link shows its address and names nobody. */
function mentionOfLink(
  href: string,
  id: string,
  label: string
): Mention | null {
  const userId = decoded(id)
  if (userId === null || !/^[@#!]/.test(userId)) return null
  const name = unescapeHtml(label)
  const shown = decoded(name)
  const isAddress = shown !== null && shown === decoded(unescapeHtml(href))
  return isAddress ? null : { userId, name }
}

/**
 * The mentions a message holds: its matrix.to links to a person or a room
 * (the link text is the name) and its « @room ». An edit starts from them.
 */
export function mentionsOfContent(content: Record<string, unknown>): Mention[] {
  const mentions: Mention[] = []
  const html =
    typeof content.formatted_body === 'string' ? content.formatted_body : ''
  for (const { groups } of html.matchAll(
    /<a href="(?<href>https:\/\/matrix\.to\/#\/(?<id>[^"?/]+)[^"]*)">(?<label>[^<]+)<\/a>/g
  )) {
    // The three groups of the pattern always match
    const { href, id, label } = groups as Record<
      'href' | 'id' | 'label',
      string
    >
    const mention = mentionOfLink(href, id, label)
    if (mention) mentions.push(mention)
  }
  if ((content['m.mentions'] as { room?: boolean } | undefined)?.room) {
    mentions.push(EVERYONE_MENTION)
  }
  return mentions
}

export interface MentionsField {
  user_ids?: string[]
  room?: boolean
}

/** Who the correction names and the original did not: only they are told. */
export function newlyMentioned(
  before: MentionsField,
  now: MentionsField
): MentionsField {
  const told = before.user_ids ?? []
  const added = (now.user_ids ?? []).filter(id => !told.includes(id))
  return {
    ...(added.length > 0 ? { user_ids: added } : {}),
    ...(now.room && !before.room ? { room: true } : {})
  }
}

/**
 * The correction of a text message (spec v1.7, « Mentions of an edit »):
 * `m.new_content` holds every mention of the new text, those of the original
 * whose name is still there and those picked while correcting; the top level
 * only the people, or the room, the original did not name yet.
 */
export function buildEditContent(
  text: string,
  original: Record<string, unknown> | undefined,
  picked: readonly Mention[],
  isEmote: boolean
): Record<string, unknown> {
  const before = (original?.['m.mentions'] ?? {}) as MentionsField
  const corrected = buildTextContent(
    text,
    keepPresentMentions(text, [
      ...picked,
      ...(original ? mentionsOfContent(original) : [])
    ]),
    isEmote
  )
  return {
    msgtype: corrected.msgtype,
    // What clients without edits show
    body: `* ${text}`,
    'm.mentions': newlyMentioned(
      before,
      corrected['m.mentions'] as MentionsField
    ),
    'm.new_content': corrected
  }
}
