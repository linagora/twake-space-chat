import { normalizeForSearch } from './message'

export interface RoomMember {
  userId: string
  name: string
  /** `mxc://` URI. */
  avatarUrl: string | null
  /** Announces commands in the room (MSC4332), or its id says so. */
  isBot: boolean
}

/** A person named in a message, so that they are notified. */
export interface Mention {
  userId: string
  /** As written in the text. */
  name: string
}

/**
 * The members the user may mean by `@query`, best first: a word of the name
 * or the user id that starts with the query, then one that contains it. The
 * user is not offered to themselves.
 */
export function matchMembers(
  members: readonly RoomMember[],
  query: string,
  ownUserId: string,
  limit = 6
): RoomMember[] {
  const wanted = normalizeForSearch(query)
  const scored = members
    .filter(member => member.userId !== ownUserId)
    .map(member => {
      const words = normalizeForSearch(
        `${member.name} ${member.userId.slice(1)}`
      ).split(/[\s:._-]+/)
      const score = words.some(word => word.startsWith(wanted))
        ? 0
        : words.some(word => word.includes(wanted))
          ? 1
          : null
      return { member, score }
    })
    .filter(
      (entry): entry is { member: RoomMember; score: number } =>
        entry.score !== null
    )
  return scored
    .sort(
      (a, b) => a.score - b.score || a.member.name.localeCompare(b.member.name)
    )
    .slice(0, limit)
    .map(entry => entry.member)
}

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
