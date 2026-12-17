import {
  type NewRoom,
  type NewRoomKind,
  type PageAccess
} from '@/domain/roomManagement'

import { type CreateKind } from '../createPath'

export const NO_PARENT = ''

export interface CreateValues {
  name: string
  topic: string
  parent: string
  isPublic: boolean
  isEncrypted: boolean
  access: PageAccess
  allowsReactions: boolean
  slug: string
}

export function newRoomKind(kind: Exclude<CreateKind, 'direct'>): NewRoomKind {
  if (kind === 'group') return 'discussion'
  return kind === 'feed' ? 'broadcast' : kind
}

export function buildNewRoom(
  kind: Exclude<CreateKind, 'direct'>,
  values: CreateValues
): NewRoom {
  const isPage = kind === 'page'
  return {
    name: values.name,
    topic: values.topic,
    kind: newRoomKind(kind),
    parentSpaceId: values.parent === NO_PARENT ? null : values.parent,
    isPublic: values.isPublic && !isPage,
    ...((kind === 'group' || kind === 'forum') &&
    values.isEncrypted &&
    !values.isPublic
      ? { isEncrypted: true }
      : {}),
    ...(isPage
      ? {
          page: {
            access: values.access,
            allowsReactions: values.allowsReactions,
            slug: values.slug
          }
        }
      : {})
  }
}

const ERROR_KEYS: Readonly<Record<string, string>> = {
  empty_name: 'create.nameRequired',
  invalid_address: 'create.page.invalidAddress',
  address_taken: 'create.page.addressTaken',
  forbidden: 'create.forbidden'
}

export function createErrorKey(error: string): string | null {
  return ERROR_KEYS[error] ?? null
}

export function startsWithPeople(
  kind: CreateKind,
  link: { parent: string | null; name: string | null; parentId: string | null }
): boolean {
  return (
    kind === 'group' &&
    link.parent === null &&
    link.parentId === null &&
    link.name === null
  )
}
