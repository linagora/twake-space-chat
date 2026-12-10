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

/** The directory search of `text`, which the list waits for (D187). */
export const contactSearchKey = chatKeys.contacts

/**
 * Whether the directory search of `text` is running or about to run. Only
 * observes: it never starts a request (the pickers that give their own people
 * must not hit the rate-limited directory).
 *
 * How it works: `useIsFetching` re-renders when the search starts and ends.
 * It is 0 on the first render of a new text, before the caller's own
 * `useContactChoices` has fetched, so the cache state is read too: a query
 * the caller built is still `pending` then. A disabled query (no ToM) stays
 * `pending` for ever and does not count.
 *
 * Used by: ContactSections.
 */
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

/**
 * D673: the people whose account is gone, never offered again. A person is in
 * the set when she is the peer of a direct room flagged `isPeerGone` and of no
 * direct room without it (D357: a live room keeps her offered).
 *
 * Used by: useContactChoices, RoomList (the people under the rooms).
 */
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

/**
 * The people a search of the Create flow offers (D187): the address book of
 * ToM filtered by what is typed, then the directory for who it does not hold.
 * Off (`isOn`), for a component always mounted, the book is not read: it is
 * the slowest request of ToM.
 */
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

/**
 * Whether the address book of ToM is still being read. False without ToM
 * and once it answered, even with an error. Shares the query of
 * `useContactChoices`: no second request. Used by: CreatePage.
 */
export function useIsAddressBookPending(): boolean {
  const { app, accountKey } = useChatApp()
  const bookQuery = addressBookQuery(app, accountKey)
  const { isPending } = useQuery(bookQuery)
  return bookQuery.enabled === true && isPending
}

/**
 * Who the book holds for `text`, then who only the directory found: one row
 * per person, never the user.
 */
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

/**
 * The person a Matrix id typed in full stands for (#1244), with no lookup:
 * a wrong id is caught by `unknown_user` or `server_unreachable` when it is
 * picked. Null when the text is no id. Used by: pickChoices, RoomList (the people under the rooms).
 */
export function typedContact(text: string): Contact | null {
  const id = parseMatrixUserId(text)
  return id
    ? {
        userId: id,
        // The localpart, so that a row does not show the id twice
        displayName: id.slice(1, id.indexOf(':')),
        firstName: null,
        lastName: null,
        emails: [],
        phones: [],
        avatarUrl: null
      }
    : null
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
