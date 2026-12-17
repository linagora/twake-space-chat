import { isEmbedded } from '@/app/embedSignIn'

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

export function createBase(pathname: string): string {
  return isEmbedded(pathname)
    ? ''
    : (/^\/rooms\/[^/]+/.exec(pathname)?.[0] ?? '')
}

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

export function createHubPath(pathname: string, parent?: string): string {
  const hub = `${isEmbedded(pathname) ? '/embed' : createBase(pathname)}/new`
  return parent ? `${hub}?${new URLSearchParams({ parent }).toString()}` : hub
}

export function asCreateKind(kind: string): CreateKind {
  return CREATE_KINDS.find(each => each === kind) ?? 'group'
}

export function savedMessagesPath(pathname: string): string | undefined {
  return isEmbedded(pathname)
    ? undefined
    : `${createBase(pathname)}/activity?filter=saved`
}
