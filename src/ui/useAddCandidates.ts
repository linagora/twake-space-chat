import { useQuery } from '@tanstack/react-query'

import { type Contact } from '@/domain/contact'
import { normalizeForSearch } from '@/domain/search'

import { type PickedPeople } from './PeopleSelect'
import { useChatApp } from './chatAppContext'
import { membersQuery } from './queries'
import { useContactChoices, useRecentPeople } from './useContactChoices'

/**
 * The people « Add members » offers: the contacts for the search, the
 * members of the space, and those already checked (kept listed even when the
 * search no longer finds them), minus those already in the room.
 *
 * Used by: AddMembersDialog.
 */
export function useAddCandidates(
  query: string,
  checked: PickedPeople,
  memberIds: ReadonlySet<string>,
  spaceId: string | undefined
): { candidates: Contact[]; recent: Contact[] } {
  const { app, accountKey } = useChatApp()
  const contacts = useContactChoices(query)
  // The members of the space, already known to the client: no search needed
  const { data: spaceMembers = [] } = useQuery({
    ...membersQuery(app, accountKey, spaceId ?? ''),
    enabled: spaceId !== undefined
  })
  const needle = normalizeForSearch(query.trim())
  const fromSpace: Contact[] = spaceMembers
    .filter(
      member =>
        !member.isInvited &&
        !member.isBot &&
        normalizeForSearch(
          `${member.name} ${member.matrixName ?? ''} ${member.userId}`
        ).includes(needle)
    )
    .map(member => ({
      userId: member.userId,
      displayName: member.name,
      firstName: null,
      lastName: null,
      emails: [],
      phones: [],
      avatarUrl: member.avatarUrl
    }))
  const people = [...contacts]
  for (const person of fromSpace) {
    if (!people.some(each => each.userId === person.userId)) people.push(person)
  }
  // Those checked stay listed even when the search no longer finds them
  for (const [userId, person] of checked) {
    if (!people.some(each => each.userId === userId)) {
      people.push({
        userId,
        displayName: person.name,
        firstName: null,
        lastName: null,
        emails: [],
        phones: [],
        avatarUrl: person.avatarUrl
      })
    }
  }
  const candidates = people.filter(person => !memberIds.has(person.userId))
  const recent = useRecentPeople().filter(
    person => !memberIds.has(person.userId)
  )
  return { candidates, recent }
}
