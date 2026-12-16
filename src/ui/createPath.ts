import { isEmbedded } from '@/app/embedSignIn'

/**
 * What the « New » menu of the room list creates (D75), a Broadcast (D90)
 * and a forum (D949) included.
 */
export type CreateKind =
  'direct' | 'group' | 'feed' | 'space' | 'voice' | 'page' | 'forum'
export const CREATE_KINDS: readonly CreateKind[] = [
  'direct',
  'group',
  'feed',
  'space',
  'voice',
  'page',
  'forum'
]

/**
 * The room open when Create starts: `/rooms/<id>`, where back returns once
 * the flow has taken the main view (D326). Empty without one, and inside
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
  return `${createHubPath(pathname)}/${kind}${search ? `?${search}` : ''}`
}

/**
 * The Create page, in the main view beside the room list (D326); with
 * `parent`, the one of that space (`?parent=`), its « + » in the list.
 */
export function createHubPath(pathname: string, parent?: string): string {
  const hub = `${isEmbedded(pathname) ? '/embed' : createBase(pathname)}/new`
  return parent ? `${hub}?${new URLSearchParams({ parent }).toString()}` : hub
}

/** The kind a path names, the group when it names none we know. */
export function asCreateKind(kind: string): CreateKind {
  return CREATE_KINDS.find(each => each === kind) ?? 'group'
}

/**
 * The Activity with « Saved » chosen (D59, D318): beside the open room
 * (`/rooms/<id>/activity`) or in the place of the list (`/activity`).
 * Undefined inside Twake Space, which has no Activity.
 * Used by: the toast of a saved message (useMessageActions).
 */
export function savedMessagesPath(pathname: string): string | undefined {
  return isEmbedded(pathname)
    ? undefined
    : `${createBase(pathname)}/activity?filter=saved`
}
