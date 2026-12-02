import { useQuery } from '@tanstack/react-query'

import { type Contact } from '@/domain/contact'
import { type RoomMemberDetail } from '@/domain/roomManagement'
import { normalizeForSearch } from '@/domain/search'

import { type PickedPeople } from './PeopleSelect'
import { useChatApp } from './chatAppContext'
import { membersQuery } from './queries'
import { useContactChoices, useRecentPeople } from './useContactChoices'
import { useI18n } from './useI18n'

/**
 * The people « Add members » offers: the contacts for the search, the
 * members of the space, and those already checked (listed without a search; a
 * search lists only those who match), minus those already in the room. With a
 * search, those already in the room are listed too, greyed with `locked`
 * (« Already a member », « Invited »), the ones who are no contact as well.
 *
 * Used by: AddMembersDialog.
 */
export function useAddCandidates(
  query: string,
  checked: PickedPeople,
  memberIds: ReadonlySet<string>,
  roomId: string,
  spaceId: string | undefined
): {
  candidates: Contact[]
  recent: Contact[]
  locked: ReadonlyMap<string, string> | undefined
} {
  const { app, accountKey } = useChatApp()
  const { t } = useI18n()
  const { data: roomMembers = [] } = useQuery(
    membersQuery(app, accountKey, roomId)
  )
  const contacts = useContactChoices(query)
  // The members of the space, already known to the client: no search needed
  const { data: spaceMembers = [] } = useQuery({
    ...membersQuery(app, accountKey, spaceId ?? ''),
    enabled: spaceId !== undefined
  })
  const needle = normalizeForSearch(query.trim())
  const isSearching = needle !== ''
  const people = listPeople(
    contacts,
    spaceMembers,
    checked,
    roomMembers,
    needle
  )
  const candidates = people.filter(
    person => isSearching || !memberIds.has(person.userId)
  )
  const recent = useRecentPeople().filter(
    person => !memberIds.has(person.userId)
  )
  return {
    candidates,
    recent,
    // Only a search lists who is in the room: greyed, never pickable
    locked: isSearching ? lockedOf(memberIds, roomMembers, t) : undefined
  }
}

const MIN_MEMBER_SEARCH = 2
const GREYED_CAP = 20

const matches = (member: RoomMemberDetail, needle: string): boolean =>
  normalizeForSearch(
    `${member.name} ${member.matrixName ?? ''} ${member.userId}`
  ).includes(needle)

/** The contacts, then the space members, the checked and the room members who match. */
function listPeople(
  contacts: readonly Contact[],
  spaceMembers: readonly RoomMemberDetail[],
  checked: PickedPeople,
  roomMembers: readonly RoomMemberDetail[],
  needle: string
): Contact[] {
  const people = [...contacts]
  // A Set of the ids: a keystroke costs one lookup per member, not a scan
  const ids = new Set(people.map(each => each.userId))
  const add = (person: PickedPerson): boolean => {
    if (ids.has(person.userId)) return false
    ids.add(person.userId)
    people.push(contactOf(person))
    return true
  }
  spaceMembers
    .filter(
      member => !member.isInvited && !member.isBot && matches(member, needle)
    )
    .forEach(add)
  // Those checked stay listed without a search; a search lists only who
  // matches (they show in the footer), a checked one who matches stays ticked
  checked.forEach((person, userId) => {
    if (
      needle === '' ||
      normalizeForSearch(`${person.name} ${userId}`).includes(needle)
    )
      add({ userId, ...person })
  })
  // Members of the room are listed from two letters (as the directory search
  // does, D147), and those who are no contact are capped: a room of thousands
  // of members would draw thousands of unvirtualised rows.
  // ponytail: GREYED_CAP rows, a virtual list if people need to scroll further
  if (needle.length >= MIN_MEMBER_SEARCH)
    addCapped(
      roomMembers.filter(member => matches(member, needle)),
      add
    )
  return people
}

/** The room's people greyed: « Already a member », « Invited ». */
function lockedOf(
  memberIds: ReadonlySet<string>,
  roomMembers: readonly RoomMemberDetail[],
  t: (key: 'members.alreadyMember' | 'members.invited') => string
): Map<string, string> {
  const locked = new Map<string, string>()
  for (const id of memberIds) locked.set(id, t('members.alreadyMember'))
  for (const member of roomMembers) {
    locked.set(
      member.userId,
      t(member.isInvited ? 'members.invited' : 'members.alreadyMember')
    )
  }
  return locked
}

/** Lists the first GREYED_CAP of `members` that `add` did not know yet. */
function addCapped(
  members: readonly RoomMemberDetail[],
  add: (person: PickedPerson) => boolean
): void {
  let added = 0
  for (const member of members) {
    if (added === GREYED_CAP) return
    if (add(member)) added += 1
  }
}

interface PickedPerson {
  userId: string
  name: string
  avatarUrl: string | null
}

const contactOf = ({ userId, name, avatarUrl }: PickedPerson): Contact => ({
  userId,
  displayName: name,
  firstName: null,
  lastName: null,
  emails: [],
  phones: [],
  avatarUrl
})
