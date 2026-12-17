// The forum room: feedback of the users, each post a bug or an idea that
// people vote for and the team gives a status. A post is the root of a
// thread; what other clients show of it is its body.
import { FORUM_POST_FIELD, FORUM_STATUS_TYPE } from './extensions'
import { isRecord } from './json'

export type ForumKind = 'bug' | 'idea'

export const FORUM_STATUSES = [
  'review',
  'confirmed',
  'planned',
  'in_progress',
  'done'
] as const
export type ForumStatus = (typeof FORUM_STATUSES)[number]

export interface ForumPost {
  /** Id of its root event. */
  id: string
  title: string
  /** Null for a root written by another client. */
  kind: ForumKind | null
  body: string
  authorId: string
  authorName: string
  createdAt: number
  votes: number
  voted: boolean
  replyCount: number
  lastActivityAt: number
  status: ForumStatus | null
}

export interface NewForumPost {
  title: string
  kind: ForumKind
  text: string
}

export type ForumSort = 'votes' | 'recent'
export type ForumFilter = 'all' | ForumKind | 'open' | 'closed'

/** What the room needs to say who may set a status: the power levels. */
export type PowerLevels = Readonly<Record<string, unknown>>

/** The level a Matrix room asks for a state event it gives no level to. */
const DEFAULT_STATE_LEVEL = 50
const SIMILARITY_STEM = 5
const SMALL_WORD = 5

export function parseForumStatus(value: unknown): ForumStatus | null {
  return FORUM_STATUSES.find(status => status === value) ?? null
}

function parseKind(value: unknown): ForumKind | null {
  return value === 'bug' || value === 'idea' ? value : null
}

/** A root as a post: its field when it has one, else its first line. */
export function parseForumRoot(content: object): {
  title: string
  kind: ForumKind | null
  body: string
} {
  const fields = isRecord(content) ? content : {}
  const text = typeof fields.body === 'string' ? fields.body : ''
  const [firstLine = ''] = text.split('\n')
  const own = isRecord(fields[FORUM_POST_FIELD]) ? fields[FORUM_POST_FIELD] : {}
  return {
    title: typeof own.title === 'string' ? own.title : firstLine,
    kind: parseKind(own.kind),
    body: text.slice(firstLine.length).replace(/^\n+/, '')
  }
}

/** The content of the root of a post, as any client reads it. */
export interface ForumPostContent {
  msgtype: string
  body: string
  [FORUM_POST_FIELD]: { title: string; kind: ForumKind }
}

/** The title on one line, the body « Title, blank line, text ». */
export function buildForumPostContent(post: NewForumPost): ForumPostContent {
  const title = post.title.replace(/\s+/g, ' ').trim()
  const text = post.text.trim()
  return {
    msgtype: 'm.text',
    body: text === '' ? title : `${title}\n\n${text}`,
    [FORUM_POST_FIELD]: { title, kind: post.kind }
  }
}

export function sortForumPosts(
  posts: readonly ForumPost[],
  by: ForumSort
): ForumPost[] {
  return posts.toSorted(
    (a, b) =>
      (by === 'votes' ? b.votes - a.votes : 0) ||
      b.lastActivityAt - a.lastActivityAt ||
      a.id.localeCompare(b.id)
  )
}

export function filterForumPosts(
  posts: readonly ForumPost[],
  filter: ForumFilter
): ForumPost[] {
  return posts.filter(post => {
    if (filter === 'all') return true
    if (filter === 'open') return post.status !== 'done'
    if (filter === 'closed') return post.status === 'done'
    return post.kind === filter
  })
}

const stem = (word: string): string => word.slice(0, SIMILARITY_STEM)

/** Lower case, no accent, cut to its first letters: « notifier » is « notifications ». */
function stemsOf(text: string): string[] {
  return text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(word => word !== '')
    .map(word => (word.length < SMALL_WORD ? word : stem(word)))
}

/**
 * The posts close to what is being typed, to find a duplicate before posting.
 * With several words, two must match; small words never count.
 */
export function findSimilarPosts(
  posts: readonly ForumPost[],
  query: string
): ForumPost[] {
  const words = stemsOf(query)
  if (words.length === 0) return [...posts]
  const needed = Math.min(words.length, 2)
  const significant = words.filter(word => word.length >= SMALL_WORD)
  return posts.filter(post => {
    const known = new Set(stemsOf(`${post.title} ${post.body}`))
    return significant.filter(word => known.has(word)).length >= needed
  })
}

function levelOf(value: unknown, fallback: number): number {
  return typeof value === 'number' ? value : fallback
}

/** Whether the user's level reaches the one the room asks for the status. */
export function canSetForumStatus(
  levels: PowerLevels,
  userId: string
): boolean {
  const users = isRecord(levels.users) ? levels.users : {}
  const events = isRecord(levels.events) ? levels.events : {}
  const own = levelOf(users[userId], levelOf(levels.users_default, 0))
  const required = levelOf(
    events[FORUM_STATUS_TYPE],
    levelOf(levels.state_default, DEFAULT_STATE_LEVEL)
  )
  return own >= required
}
