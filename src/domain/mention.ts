import { normalizeForSearch } from './search'

export interface Mention {
  userId: string
  name: string
}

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

export const mentionText = (member: {
  name: string
  matrixName?: string
}): string => member.matrixName ?? member.name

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

export function namePattern(name: string): string {
  const before = WORD.test(name.charAt(0)) ? '(?<![\\p{L}\\p{N}_])' : ''
  const after = WORD.test(name.charAt(name.length - 1))
    ? '(?![\\p{L}\\p{N}_])'
    : ''
  return before + escapeRegExp(name) + after
}

export function mentionPattern(names: readonly string[]): RegExp | null {
  const wanted = [...new Set(names)].filter(name => name !== '')
  if (wanted.length === 0) return null
  const alternatives = wanted
    .sort((a, b) => b.length - a.length)
    .map(namePattern)
    .join('|')
  return new RegExp(`(${alternatives})`, 'gu')
}

export interface LinkableRoom {
  id: string
  name: string
  alias?: string | null
}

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

export function roomMentionRef(room: LinkableRoom): string {
  return room.alias ?? room.id
}

export function roomMentionText(room: LinkableRoom): string {
  return room.alias ?? `#${room.name}`
}

export function isRoomMention(mention: Mention): boolean {
  return mention.userId.startsWith('#') || mention.userId.startsWith('!')
}

export const EVERYONE_MENTION: Mention = { userId: '@room', name: '@room' }

export const EVERYONE_IN_TEXT = /(?<![\p{L}\p{N}_])@room(?![\p{L}\p{N}_])/iu

export function isEveryoneMention(mention: Mention): boolean {
  return mention.userId === EVERYONE_MENTION.userId
}

export function offersEveryone(query: string): boolean {
  const wanted = normalizeForSearch(query)
  return (
    wanted !== '' &&
    ['room', 'all', 'everyone'].some(word => word.startsWith(wanted))
  )
}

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
