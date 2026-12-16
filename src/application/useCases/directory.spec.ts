import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { type Contact } from '@/domain/contact'
import { InMemoryDirectory } from '@/test/fakes/InMemoryDirectory'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'

import {
  makeFetchMeetingAttendees,
  makeFetchPerson,
  makeAddContact,
  makeInviteContact,
  makeRemoveContact,
  makeUpdateContact,
  makeSearchContacts
} from './directory'

const BOB: Contact = {
  userId: '@bob:twake.app',
  displayName: 'Bob Durand',
  firstName: 'Bob',
  lastName: 'Durand',
  emails: [],
  phones: [],
  avatarUrl: null
}

describe('searchContacts', () => {
  it('finds people and tracks that a search ran, never what was typed', async () => {
    const analytics = new InMemoryAnalytics()
    const search = makeSearchContacts({
      directory: new InMemoryDirectory({ contacts: [BOB] }),
      analytics
    })

    const contacts = await search(' durand ', 'keyboard')

    expect(contacts).toEqual([BOB])
    expect(analytics.events).toEqual([
      { name: 'contacts_searched', input: 'keyboard', resultCount: 1 }
    ])
    expect(JSON.stringify(analytics.events)).not.toContain('durand')
  })

  it('does not ask the server for an empty query', async () => {
    const search = makeSearchContacts({
      directory: new InMemoryDirectory({ contacts: [BOB] }),
      analytics: new InMemoryAnalytics()
    })

    expect(await search('  ', 'keyboard')).toEqual([])
  })

  it('hands the signal of the search to the directory, so an outdated one is cancelled', async () => {
    const directory = new InMemoryDirectory({ contacts: [BOB] })
    const fetchContacts = jest.spyOn(directory, 'fetchContacts')
    // The use case takes the signal of its caller (the query of the screen)
    const search = makeSearchContacts({
      directory,
      analytics: new InMemoryAnalytics()
    }) as (
      query: string,
      input: 'keyboard',
      signal: AbortSignal
    ) => Promise<readonly Contact[]>
    const outdated = new AbortController()

    await search('bob', 'keyboard', outdated.signal)

    expect(fetchContacts).toHaveBeenCalledWith('bob', outdated.signal)
  })
})

describe('inviteContact', () => {
  it('invites an e-mail address and tracks the medium, not the address', async () => {
    const directory = new InMemoryDirectory({})
    const analytics = new InMemoryAnalytics()

    const result = await makeInviteContact({ directory, analytics })(
      ' friend@example.com ',
      'pointer'
    )

    expect(result).toEqual({ ok: true })
    expect(directory.invitations).toEqual([
      { contact: 'friend@example.com', medium: 'email' }
    ])
    expect(analytics.events.map(event => event.name)).toEqual([
      'invitation_sent',
      'invitation_succeeded'
    ])
    expect(JSON.stringify(analytics.events)).not.toContain('friend')
  })

  it('refuses something that is not an address, without calling ToM', async () => {
    const directory = new InMemoryDirectory({})
    const analytics = new InMemoryAnalytics()

    const result = await makeInviteContact({ directory, analytics })(
      'nobody',
      'pointer'
    )

    expect(result).toEqual({ ok: false, error: 'invalid_contact' })
    expect(directory.invitations).toEqual([])
    expect(analytics.events.at(-1)).toEqual({
      name: 'invitation_failed',
      errorCode: 'invalid_contact'
    })
  })

  it('reports invitations that the organisation switched off', async () => {
    const result = await makeInviteContact({
      directory: new InMemoryDirectory({ invitationsEnabled: false }),
      analytics: new InMemoryAnalytics()
    })('a@b.co', 'pointer')

    expect(result).toEqual({ ok: false, error: 'invitations_disabled' })
  })
})

describe('addContact and removeContact', () => {
  it('adds a person to the address book, then takes them out, and tracks both', async () => {
    const directory = new InMemoryDirectory({})
    const analytics = new InMemoryAnalytics()

    await makeAddContact({ directory, analytics })(
      { userId: BOB.userId, displayName: BOB.displayName },
      'pointer'
    )
    const [added] = await directory.fetchAddressBook()
    expect(added?.userId).toBe(BOB.userId)

    await makeRemoveContact({ directory, analytics })(
      added?.contactId ?? '',
      'pointer'
    )
    expect(await directory.fetchAddressBook()).toEqual([])
    expect(analytics.events.map(event => event.name)).toEqual([
      'contact_added',
      'contact_removed'
    ])
  })
})

describe('updateContact', () => {
  it('renames a person of the address book and tracks it', async () => {
    const directory = new InMemoryDirectory({})
    const analytics = new InMemoryAnalytics()
    await makeAddContact({ directory, analytics })(
      { userId: BOB.userId, displayName: BOB.displayName },
      'pointer'
    )
    const [added] = await directory.fetchAddressBook()

    await makeUpdateContact({ directory, analytics })(
      added?.contactId ?? '',
      { userId: BOB.userId, displayName: 'Bobby' },
      'pointer'
    )

    expect((await directory.fetchAddressBook())[0]?.displayName).toBe('Bobby')
    expect(analytics.events.at(-1)?.name).toBe('contact_updated')
  })

  it('refuses a name past 100 characters, added or renamed (D351)', async () => {
    const directory = new InMemoryDirectory({})
    const analytics = new InMemoryAnalytics()
    const person = { userId: BOB.userId, displayName: 'x'.repeat(101) }

    const added = await makeAddContact({ directory, analytics })(
      person,
      'pointer'
    )
    const renamed = await makeUpdateContact({ directory, analytics })(
      'c1',
      person,
      'pointer'
    )

    expect(added).toEqual({ ok: false, error: 'name_too_long' })
    expect(renamed).toEqual({ ok: false, error: 'name_too_long' })
    expect(await directory.fetchAddressBook()).toEqual([])
  })
})

describe('fetchMeetingAttendees', () => {
  const roomManagement = {
    fetchMembers: () =>
      Promise.resolve([
        {
          userId: '@bob:twake.test',
          name: 'Bob',
          avatarUrl: null,
          powerLevel: 0,
          role: 'member' as const,
          isInvited: false,
          isBot: false,
          isReadOnly: false,
          isCreator: false,
          isOwner: false
        }
      ])
  }

  it('reads the addresses in the address book', async () => {
    const fetchAttendees = makeFetchMeetingAttendees({
      roomManagement,
      directory: new InMemoryDirectory({
        contacts: [
          {
            userId: '@bob:twake.test',
            displayName: 'Bob',
            firstName: null,
            lastName: null,
            emails: ['bob@twake.test'],
            phones: [],
            avatarUrl: null
          }
        ]
      })
    })

    expect(await fetchAttendees('!room', '@alice:twake.test')).toEqual({
      emails: ['bob@twake.test'],
      missingCount: 0
    })
  })

  it('leaves everybody out without ToM', async () => {
    const fetchAttendees = makeFetchMeetingAttendees({
      roomManagement,
      directory: null
    })

    expect(await fetchAttendees('!room', '@alice:twake.test')).toEqual({
      emails: [],
      missingCount: 1
    })
  })

  // #1361, decision of 2026-11-28: a failed /members gives the members
  // already known by default; a meeting still invites them.
  it('invites the members already known when the full member list cannot be read', async () => {
    const rooms = new InMemoryRoomManagement()
    rooms.members.set('!room', [
      {
        userId: '@bob:twake.test',
        name: 'Bob',
        avatarUrl: null,
        powerLevel: 0,
        role: 'member',
        isInvited: false,
        isBot: false,
        isReadOnly: false,
        isCreator: false,
        isOwner: false
      }
    ])
    rooms.membersUnreadable.add('!room')
    const fetchAttendees = makeFetchMeetingAttendees({
      roomManagement: rooms,
      directory: new InMemoryDirectory({
        contacts: [
          {
            userId: '@bob:twake.test',
            displayName: 'Bob',
            firstName: null,
            lastName: null,
            emails: ['bob@twake.test'],
            phones: [],
            avatarUrl: null
          }
        ]
      })
    })

    expect(await fetchAttendees('!room', '@alice:twake.test')).toEqual({
      emails: ['bob@twake.test'],
      missingCount: 0
    })
  })
})

/*
 * The card of a person: the own ToM knows the people of the own server; a
 * person of another server is read from the ToM of their server, where their
 * settings and address book live.
 */
describe('fetchPerson', () => {
  const REMOTE: Contact = { ...BOB, emails: ['bob@twake.app'] }
  const OWN: Contact = {
    ...BOB,
    userId: '@carol:linagora.com',
    emails: ['carol@linagora.com']
  }
  const remotePeople = (
    found: Contact | null
  ): { fetchContact: jest.Mock<Promise<Contact | null>, [string]> } => ({
    fetchContact: jest.fn((_userId: string) => Promise.resolve(found))
  })

  it('reads a person of the own server from the own ToM, not from a remote one', async () => {
    const remote = remotePeople(REMOTE)
    const fetchPerson = makeFetchPerson({
      directory: new InMemoryDirectory({ contacts: [OWN] }),
      remotePeople: remote,
      ownUserId: '@alice:linagora.com'
    })

    expect(await fetchPerson(OWN.userId)).toEqual(OWN)
    expect(remote.fetchContact).not.toHaveBeenCalled()
  })

  it('reads a person of another server from the ToM of their server, not from the own one', async () => {
    const remote = remotePeople(REMOTE)
    const fetchPerson = makeFetchPerson({
      // the own ToM would answer with the bare person, no e-mail
      directory: new InMemoryDirectory({ contacts: [BOB] }),
      remotePeople: remote,
      ownUserId: '@alice:linagora.com'
    })

    expect(await fetchPerson(BOB.userId)).toEqual(REMOTE)
    expect(remote.fetchContact).toHaveBeenCalledWith(BOB.userId)
  })

  it('answers null for a person of another server whose ToM does not know them, without asking the own ToM', async () => {
    const fetchPerson = makeFetchPerson({
      directory: new InMemoryDirectory({ contacts: [BOB] }),
      remotePeople: remotePeople(null),
      ownUserId: '@alice:linagora.com'
    })

    expect(await fetchPerson(BOB.userId)).toBeNull()
  })

  it('compares the server part of the ids, not the whole id', async () => {
    const remote = remotePeople(REMOTE)
    const fetchPerson = makeFetchPerson({
      directory: new InMemoryDirectory({ contacts: [OWN] }),
      remotePeople: remote,
      ownUserId: '@alice:linagora.com'
    })

    await fetchPerson('@bob:linagora.com')

    expect(remote.fetchContact).not.toHaveBeenCalled()
  })
})
