import { useQuery } from '@tanstack/react-query'

import { type Contact } from '@/domain/contact'
import { normalizeForSearch } from '@/domain/search'

import { useChatApp } from './chatAppContext'
import { addressBookQuery } from './queries'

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
  const shown = book.filter(contact =>
    normalizeForSearch(
      [contact.displayName, contact.userId, ...contact.emails].join(' ')
    ).includes(needle)
  )
  for (const contact of found) {
    if (!shown.some(each => each.userId === contact.userId)) shown.push(contact)
  }
  // Never the user
  return shown.filter(contact => contact.userId !== userId)
}
