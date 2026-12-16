import {
  type NewRoom,
  type NewRoomKind,
  type PageAccess
} from '@/domain/roomManagement'

import { type CreateKind } from '../createPath'

/** The empty value of the space select: the room is made in no space. */
export const NO_PARENT = ''

/** What the user typed or chose in the Create form, ready to become a room. */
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

/** The kind of room the domain makes for a Create page (a group is a discussion, a feed a broadcast). */
export function newRoomKind(kind: Exclude<CreateKind, 'direct'>): NewRoomKind {
  if (kind === 'group') return 'discussion'
  return kind === 'feed' ? 'broadcast' : kind
}

/**
 * The room to make from the form. Never public for a Broadcast (it has its
 * own access), encrypted only for a group or a forum (D949) left in the clear
 * by « public » (a public room is in the clear).
 */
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

/** The i18n key that says a failed creation, or null for an error to describe by its reason. */
export function createErrorKey(error: string): string | null {
  return ERROR_KEYS[error] ?? null
}

/** A new group starts with its people unless the link already says what it is for (D187). */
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
