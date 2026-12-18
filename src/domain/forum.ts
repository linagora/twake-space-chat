import { type Attachment, type AttachmentUpload } from './attachment'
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
  id: string
  title: string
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
  image: Attachment | null
  tags: readonly string[]
}

export interface NewForumPost {
  title: string
  kind: ForumKind
  text: string
  image?: AttachmentUpload
  tags?: readonly string[]
}

export type ForumSort = 'votes' | 'recent'
export type ForumFilter =
  'all' | ForumKind | 'open' | 'closed' | `tag:${string}`

export const MAX_FORUM_TAGS = 5
export const MAX_FORUM_TAG_LENGTH = 30

/** Trims the tags, drops the empty ones and the duplicates (any case), keeping the first spelling and the order. */
export function normalizeForumTags(tags: readonly string[]): string[] {
  const seen = new Set<string>()
  return tags
    .map(tag => tag.trim())
    .filter(tag => {
      const key = tag.toLowerCase()
      if (tag === '' || seen.has(key)) return false
      seen.add(key)
      return true
    })
}

/** The tags of the field of a post root; [] when there is none or it is malformed. */
export function parseForumTags(content: object): string[] {
  const own: unknown = isRecord(content) ? content[FORUM_POST_FIELD] : undefined
  const tags = isRecord(own) ? own.tags : undefined
  return Array.isArray(tags)
    ? normalizeForumTags(tags.filter(tag => typeof tag === 'string'))
    : []
}

/** The distinct tags of the posts (any case), sorted: what the list offers as filters. */
export function forumTagsOf(posts: readonly ForumPost[]): string[] {
  return normalizeForumTags(posts.flatMap(post => post.tags)).toSorted((a, b) =>
    a.localeCompare(b)
  )
}

export type PowerLevels = Readonly<Record<string, unknown>>

const DEFAULT_STATE_LEVEL = 50
const SIMILARITY_STEM = 5
const SMALL_WORD = 5

export function parseForumStatus(value: unknown): ForumStatus | null {
  return FORUM_STATUSES.find(status => status === value) ?? null
}

function parseKind(value: unknown): ForumKind | null {
  return value === 'bug' || value === 'idea' ? value : null
}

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

/** What the upload of the image of a post gave: its `url` (or `file` when encrypted) and its `info`. */
export type ForumPostMedia = Readonly<Record<string, unknown>> & {
  info: object
}

export interface ForumPostContent {
  msgtype: string
  body: string
  filename?: string
  info?: object
  [FORUM_POST_FIELD]: { title: string; kind: ForumKind; tags?: string[] }
}

/**
 * The content of the root of a post. With `media` the root is an `m.image`
 * whose caption is the title and the text (Matrix 1.10 captions, `filename`
 * holds the name of the file); without, an `m.text`.
 */
export function buildForumPostContent(
  post: NewForumPost,
  media?: ForumPostMedia
): ForumPostContent {
  const title = post.title.replace(/\s+/g, ' ').trim()
  const text = post.text.trim()
  const tags = normalizeForumTags(post.tags ?? [])
  return {
    msgtype: media ? 'm.image' : 'm.text',
    body: text === '' ? title : `${title}\n\n${text}`,
    ...(media && { filename: post.image?.name, ...media }),
    [FORUM_POST_FIELD]: {
      title,
      kind: post.kind,
      ...(tags.length > 0 && { tags })
    }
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

const hasTag = (post: ForumPost, tag: string): boolean =>
  post.tags.some(own => own.toLowerCase() === tag.toLowerCase())

export function filterForumPosts(
  posts: readonly ForumPost[],
  filter: ForumFilter
): ForumPost[] {
  return posts.filter(post => {
    if (filter === 'all') return true
    if (filter === 'open') return post.status !== 'done'
    if (filter === 'closed') return post.status === 'done'
    if (filter.startsWith('tag:')) return hasTag(post, filter.slice(4))
    return post.kind === filter
  })
}

const stem = (word: string): string => word.slice(0, SIMILARITY_STEM)

function stemsOf(text: string): string[] {
  return text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(word => word !== '')
    .map(word => (word.length < SMALL_WORD ? word : stem(word)))
}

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
