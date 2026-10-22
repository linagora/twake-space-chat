import { isEmbedded } from '@/app/embedSignIn'

/**
 * What the « New » menu of the room list creates (D75), a Broadcast (D90)
 * included.
 */
export type CreateKind =
  'direct' | 'group' | 'feed' | 'space' | 'voice' | 'page'
export const CREATE_KINDS: readonly CreateKind[] = [
  'direct',
  'group',
  'feed',
  'space',
  'voice',
  'page'
]

/**
 * The room open when Create starts: `/rooms/<id>`, where back returns once
 * the flow has taken the main view (D315). Empty without one, and inside
 * Twake Space, which has no room list.
 */
export function createBase(pathname: string): string {
  return isEmbedded(pathname)
    ? ''
    : (/^\/rooms\/[^/]+/.exec(pathname)?.[0] ?? '')
}

/**
 * Where a new conversation is made: `/new/<kind>`, `?parent=` a space,
 * `?name=` what was typed in Spotchat. Inside Twake Space under `/embed/`.
 */
export function createPath(
  kind: CreateKind,
  pathname: string,
  options: { parent?: string; name?: string } = {}
): string {
  const query = new URLSearchParams()
  if (options.parent) query.set('parent', options.parent)
  if (options.name) query.set('name', options.name)
  const search = query.toString()
  return `${isEmbedded(pathname) ? '/embed' : createBase(pathname)}/new/${kind}${search ? `?${search}` : ''}`
}

/** The Create page, in the main view beside the room list (D315). */
export function createHubPath(pathname: string): string {
  return `${isEmbedded(pathname) ? '/embed' : createBase(pathname)}/new`
}

/** The kind a path names, the group when it names none we know. */
export function asCreateKind(kind: string): CreateKind {
  return CREATE_KINDS.find(each => each === kind) ?? 'group'
}
