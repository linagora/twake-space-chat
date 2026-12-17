import { useQuery } from '@tanstack/react-query'

import { type Contact } from '@/domain/contact'
import { type RoomMemberDetail } from '@/domain/roomManagement'
import { normalizeForSearch } from '@/domain/search'

import { type PickedPeople } from './PeopleSelect'
import { useChatApp } from './chatAppContext'
import { membersQuery } from './queries'
import { useContactChoices, useRecentPeople } from './useContactChoices'
import { useI18n } from './useI18n'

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
    locked: isSearching ? lockedOf(memberIds, roomMembers, t) : undefined
  }
}

const MIN_MEMBER_SEARCH = 2
const GREYED_CAP = 20

const matches = (member: RoomMemberDetail, needle: string): boolean =>
  normalizeForSearch(
    `${member.name} ${member.matrixName ?? ''} ${member.userId}`
  ).includes(needle)

function listPeople(
  contacts: readonly Contact[],
  spaceMembers: readonly RoomMemberDetail[],
  checked: PickedPeople,
  roomMembers: readonly RoomMemberDetail[],
  needle: string
): Contact[] {
  const people = [...contacts]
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
  checked.forEach((person, userId) => {
    if (
      needle === '' ||
      normalizeForSearch(`${person.name} ${userId}`).includes(needle)
    )
      add({ userId, ...person })
  })
  if (needle.length >= MIN_MEMBER_SEARCH)
    addCapped(
      roomMembers.filter(member => matches(member, needle)),
      add
    )
  return people
}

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
