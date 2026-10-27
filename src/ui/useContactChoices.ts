import { useQuery } from '@tanstack/react-query'

import { BOT_ID_PATTERN } from '@/domain/botCommand'
import { type Contact } from '@/domain/contact'
import { normalizeForSearch } from '@/domain/search'

import { useChatApp } from './chatAppContext'
import { addressBookQuery, roomListQuery } from './queries'

/** The directory search of `text`, which the list waits for (D187). */
export const contactSearchKey = (
  accountKey: string,
  text: string
): readonly unknown[] => ['contacts', accountKey, text]

/**
 * The people a search of the Create flow offers (D187): the address book of
 * ToM filtered by what is typed, then the directory for who it does not hold.
 */
export function useContactChoices(query: string): Contact[] {
  const { app, accountKey, userId } = useChatApp()
  const { data: book = [] } = useQuery(addressBookQuery(app, accountKey))
  const text = query.trim()
  const { data: found = [] } = useQuery({
    queryKey: contactSearchKey(accountKey, text),
    enabled: app.contacts.searchContacts !== null && text.length >= 2,
    queryFn: () => app.contacts.searchContacts?.(text, 'keyboard') ?? []
  })
  const needle = normalizeForSearch(text)
  const shown: Contact[] = []
  // One row per person, even when the book holds them twice
  for (const contact of book) {
    if (
      !shown.some(each => each.userId === contact.userId) &&
      normalizeForSearch(
        [contact.displayName, contact.userId, ...contact.emails].join(' ')
      ).includes(needle)
    )
      shown.push(contact)
  }
  for (const contact of found) {
    if (!shown.some(each => each.userId === contact.userId)) shown.push(contact)
  }
  // Never the user
  return shown.filter(contact => contact.userId !== userId)
}

/**
 * « People you talk to » (UX-2): the other person of each direct room, most
 * recent first. Never a bot or the assistant, nor someone who left.
 */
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
      // A direct room with a name of its own does not give the person's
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
