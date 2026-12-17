import { useIsFetching, useQuery, useQueryClient } from '@tanstack/react-query'

import { BOT_ID_PATTERN } from '@/domain/botCommand'
import { type Contact } from '@/domain/contact'
import { parseMatrixUserId } from '@/domain/roomManagement'
import { normalizeForSearch } from '@/domain/search'

import { useChatApp } from './chatAppContext'
import {
  chatKeys,
  addressBookQuery,
  contactSearchQuery,
  roomListQuery
} from './queries'

export const contactSearchKey = chatKeys.contacts

export function useIsDirectorySearching(text: string): boolean {
  const { app, accountKey } = useChatApp()
  const queryKey = contactSearchKey(accountKey, text)
  const isFetching = useIsFetching({ queryKey }) > 0
  const state = useQueryClient().getQueryState(queryKey)
  return (
    isFetching ||
    (contactSearchQuery(app, accountKey, text).enabled === true &&
      state?.status === 'pending')
  )
}

export function useGonePeers(): Set<string> {
  const { app, accountKey } = useChatApp()
  const { data: entries = [] } = useQuery(roomListQuery(app, accountKey))
  const gone = new Set<string>()
  const live = new Set<string>()
  for (const { room } of entries) {
    if (!room.directUserId) continue
    ;(room.isPeerGone === true ? gone : live).add(room.directUserId)
  }
  for (const id of live) gone.delete(id)
  return gone
}

export function useContactChoices(query: string, isOn = true): Contact[] {
  const { app, accountKey, userId } = useChatApp()
  const bookQuery = addressBookQuery(app, accountKey)
  const { data: book = [] } = useQuery({
    ...bookQuery,
    enabled: isOn && bookQuery.enabled
  })
  const text = query.trim()
  const { data: found = [] } = useQuery(
    contactSearchQuery(app, accountKey, text)
  )
  const gone = useGonePeers()
  return pickChoices(book, found, text, userId).filter(
    ({ userId: id }) => !gone.has(id)
  )
}

export function useIsAddressBookPending(): boolean {
  const { app, accountKey } = useChatApp()
  const bookQuery = addressBookQuery(app, accountKey)
  const { isPending } = useQuery(bookQuery)
  return bookQuery.enabled === true && isPending
}

export function pickChoices(
  book: readonly Contact[],
  found: readonly Contact[],
  text: string,
  userId: string
): Contact[] {
  const needle = normalizeForSearch(text)
  const matching = book.filter(contact =>
    normalizeForSearch(
      [contact.displayName, contact.userId, ...contact.emails].join(' ')
    ).includes(needle)
  )
  const byPerson = new Map<string, Contact>()
  for (const contact of [...matching, ...found]) {
    if (!byPerson.has(contact.userId)) byPerson.set(contact.userId, contact)
  }
  const typed = typedContact(text)
  if (typed && !byPerson.has(typed.userId)) byPerson.set(typed.userId, typed)
  byPerson.delete(userId)
  return [...byPerson.values()]
}

export function typedContact(text: string): Contact | null {
  const id = parseMatrixUserId(text)
  return id
    ? {
        userId: id,
        displayName: id.slice(1, id.indexOf(':')),
        firstName: null,
        lastName: null,
        emails: [],
        phones: [],
        avatarUrl: null
      }
    : null
}

export function useRecentPeople(): Contact[] {
  const { app, accountKey, userId } = useChatApp()
  const { data: entries = [] } = useQuery(roomListQuery(app, accountKey))
  const seen = new Set<string>()
  const people: Contact[] = []
  for (const { room } of entries) {
    const id = room.directUserId
    if (
      room.kind !== 'direct' ||
      !id ||
      id === userId ||
      room.isPeerGone === true ||
      room.hasName === true ||
      BOT_ID_PATTERN.test(id) ||
      seen.has(id)
    )
      continue
    seen.add(id)
    people.push({
      userId: id,
      displayName: room.name,
      firstName: null,
      lastName: null,
      emails: [],
      phones: [],
      avatarUrl: room.avatarUrl ?? null
    })
  }
  return people
}
