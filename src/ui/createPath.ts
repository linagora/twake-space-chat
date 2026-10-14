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
  return `${isEmbedded(pathname) ? '/embed' : ''}/new/${kind}${search ? `?${search}` : ''}`
}

/** The Create page, in place of the room list (Dxxx). */
export function createHubPath(pathname: string): string {
  return `${isEmbedded(pathname) ? '/embed' : ''}/new`
}
