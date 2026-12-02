import { normalizeForSearch } from './search'

/**
 * A person named in a message, so that they are notified, or a room linked
 * in it (`userId` is then its alias or id, see `isRoomMention`).
 */
export interface Mention {
  userId: string
  /** As written in the text. */
  name: string
}

/**
 * The members the user may mean by `@query`, best first: a word of the name
 * (the one the user gave the person, or the Matrix one) or the user id that
 * starts with the query, then one that contains it. The user is not offered
 * to themselves.
 */
export function matchMembers<
  T extends { userId: string; name: string; matrixName?: string }
>(members: readonly T[], query: string, ownUserId: string, limit = 25): T[] {
  const wanted = normalizeForSearch(query)
  const scored = members
    .filter(member => member.userId !== ownUserId)
    .map(member => {
      const words = normalizeForSearch(
        `${member.name} ${member.matrixName ?? ''} ${member.userId.slice(1)}`
      ).split(/[\s:._-]+/)
      // A query holding « : » is a Matrix id, which the words cut apart
      const id = member.userId.toLowerCase()
      const score =
        words.some(word => word.startsWith(wanted)) ||
        id.startsWith(wanted) ||
        id.slice(1).startsWith(wanted)
          ? 0
          : words.some(word => word.includes(wanted)) || id.includes(wanted)
            ? 1
            : null
      return { member, score }
    })
    .filter(
      (entry): entry is { member: T; score: number } => entry.score !== null
    )
  return scored
    .sort(
      (a, b) => a.score - b.score || a.member.name.localeCompare(b.member.name)
    )
    .slice(0, limit)
    .map(entry => entry.member)
}

/**
 * What a mention writes in the message: the Matrix name, never the name the
 * user gave the person, which stays private (D302).
 */
export const mentionText = (member: {
  name: string
  matrixName?: string
}): string => member.matrixName ?? member.name

/**
 * The mentions picked while writing that the text still holds: one erased
 * after being picked notifies nobody. Each person once.
 */
export function keepPresentMentions(
  text: string,
  mentions: readonly Mention[]
): Mention[] {
  const kept = new Map<string, Mention>()
  for (const mention of mentions) {
    if (text.includes(mention.name) && !kept.has(mention.userId)) {
      kept.set(mention.userId, mention)
    }
  }
  return [...kept.values()]
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

const WORD = /[\p{L}\p{N}_]/u

/**
 * A name as a mention, never glued to a word: « Jean » is not in
 * « Jeanne ». The rule of the send (the links of the formatted body) and of
 * the marks of the composer.
 */
export function namePattern(name: string): string {
  const before = WORD.test(name.charAt(0)) ? '(?<![\\p{L}\\p{N}_])' : ''
  const after = WORD.test(name.charAt(name.length - 1))
    ? '(?![\\p{L}\\p{N}_])'
    : ''
  return before + escapeRegExp(name) + after
}

/**
 * The names picked while writing, as one pattern that finds each of them in
 * the text, longest first (« Jean Lepierre » is not « Jean » and text); its
 * one group is the name. Global: read it with `split`, `matchAll` or
 * `replace`, which ignore `lastIndex`. Null without a name.
 */
export function mentionPattern(names: readonly string[]): RegExp | null {
  const wanted = [...new Set(names)].filter(name => name !== '')
  if (wanted.length === 0) return null
  const alternatives = wanted
    .sort((a, b) => b.length - a.length)
    .map(namePattern)
    .join('|')
  return new RegExp(`(${alternatives})`, 'gu')
}

/** A room the user may link, as the composer offers it. */
export interface LinkableRoom {
  id: string
  name: string
  /** The canonical alias, e.g. `#general:twake.app`. */
  alias?: string | null
}

/**
 * The rooms the user may mean by `#query`, best first: a word of the name or
 * of the alias that starts with the query, then one that contains it.
 */
export function matchRooms<T extends LinkableRoom>(
  rooms: readonly T[],
  query: string,
  limit = 25
): T[] {
  const wanted = normalizeForSearch(query)
  return rooms
    .map(room => {
      const words = normalizeForSearch(
        `${room.name} ${room.alias?.slice(1) ?? ''}`
      ).split(/[\s:._-]+/)
      const score = words.some(word => word.startsWith(wanted))
        ? 0
        : words.some(word => word.includes(wanted))
          ? 1
          : null
      return { room, score }
    })
    .filter(
      (entry): entry is { room: T; score: number } => entry.score !== null
    )
    .sort((a, b) => a.score - b.score || a.room.name.localeCompare(b.room.name))
    .slice(0, limit)
    .map(entry => entry.room)
}

/** A room is linked by its alias when it has one, else by its id. */
export function roomMentionRef(room: LinkableRoom): string {
  return room.alias ?? room.id
}

/** What the text shows for a linked room: its alias, else « # » and its name. */
export function roomMentionText(room: LinkableRoom): string {
  return room.alias ?? `#${room.name}`
}

/** The mention names a room (its alias or id) rather than a person. */
export function isRoomMention(mention: Mention): boolean {
  return mention.userId.startsWith('#') || mention.userId.startsWith('!')
}

/** The mention of everyone in the room (`m.mentions.room`, spec v1.7). */
export const EVERYONE_MENTION: Mention = { userId: '@room', name: '@room' }

/**
 * « @room » as the push rules read it in a text: not glued to a letter,
 * digit or « _ » on either side, so never in « foo@room.com » or
 * « @roommate »; any case. The bubble draws its own copy (`ds/` imports no
 * domain): `ds/RichText/roomMention.tsx`.
 */
export const EVERYONE_IN_TEXT = /(?<![\p{L}\p{N}_])@room(?![\p{L}\p{N}_])/iu

/** The mention notifies everyone in the room rather than one person. */
export function isEveryoneMention(mention: Mention): boolean {
  return mention.userId === EVERYONE_MENTION.userId
}

/**
 * « @room » is offered first once the user types a word of it, or « all »
 * or « everyone », the names other apps give it; never first for a bare
 * « @ », where Enter would notify everyone by mistake.
 */
export function offersEveryone(query: string): boolean {
  const wanted = normalizeForSearch(query)
  return (
    wanted !== '' &&
    ['room', 'all', 'everyone'].some(word => word.startsWith(wanted))
  )
}

/**
 * « @room » among the people found: first when asked by name, last after a
 * bare « @ » (as Slack does, Enter still takes a person), else not there.
 */
export function withEveryone<T>(
  people: readonly T[],
  everyone: T,
  query: string,
  canMentionEveryone: boolean
): T[] {
  if (!canMentionEveryone) return [...people]
  if (offersEveryone(query)) return [everyone, ...people]
  return query.trim() === '' && people.length > 0
    ? [...people, everyone]
    : [...people]
}
