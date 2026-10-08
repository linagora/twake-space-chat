import {
  parseAddressBook,
  parseContact,
  parseContactMatches,
  parseInvitations
} from './tomContacts'

// What a real ToM answers for `bob`, shortened
const BOB = {
  address: '@bob:localhost',
  uid: '@bob:localhost',
  display_name: 'bob',
  sn: 'Durand',
  last_name: 'Durand',
  first_name: 'Bob',
  givenName: 'Bob',
  avatar_url: '',
  emails: ['bob@twake.test'],
  mail: 'bob@twake.test',
  phones: []
}

describe('parseContact', () => {
  it('reads a person as ToM describes them', () => {
    expect(parseContact(BOB)).toEqual({
      userId: '@bob:localhost',
      displayName: 'bob',
      firstName: 'Bob',
      lastName: 'Durand',
      emails: ['bob@twake.test'],
      phones: [],
      avatarUrl: null
    })
  })

  it('falls back on the Matrix id for the name, and on the older fields', () => {
    expect(
      parseContact({ uid: '@a:t', givenName: 'A', sn: 'B' })
    ).toMatchObject({
      displayName: '@a:t',
      firstName: 'A',
      lastName: 'B'
    })
  })

  it('is null without a Matrix id', () => {
    expect(parseContact({ display_name: 'x' })).toBe(null)
    expect(parseContact('nope')).toBe(null)
  })
})

describe('parseContactMatches', () => {
  it('lists the active matches, then the inactive ones', () => {
    const matches = parseContactMatches({
      matches: [BOB],
      inactive_matches: [{ uid: '@carl:localhost' }, { nothing: true }]
    })

    expect(matches.map(contact => contact.userId)).toEqual([
      '@bob:localhost',
      '@carl:localhost'
    ])
  })

  it('leaves the assistants out', () => {
    const matches = parseContactMatches({
      matches: [
        BOB,
        { uid: '@bot_bob:localhost' },
        { uid: '@hermes_x:localhost' }
      ]
    })

    expect(matches.map(contact => contact.userId)).toEqual(['@bob:localhost'])
  })

  it('is empty for an answer it does not understand', () => {
    expect(parseContactMatches(null)).toEqual([])
    expect(parseContactMatches({ matches: 'x' })).toEqual([])
  })
})

describe('parseAddressBook', () => {
  it('reads the contacts of ToM by name, once each, with their mail and phone', () => {
    expect(
      parseAddressBook({
        contacts: [
          { mxid: '@zoe:t', display_name: 'Zoé', mail: 'zoe@t', active: true },
          { mxid: '@bob:t', display_name: 'Bob', mobile: '+33600' },
          { mxid: '@bob:t', display_name: 'Bob again' },
          { display_name: 'No id' }
        ]
      }).map(contact => [contact.displayName, contact.emails, contact.phones])
    ).toEqual([
      ['Bob', [], ['+33600']],
      ['Zoé', ['zoe@t'], []]
    ])
  })

  it('reads nothing from an answer without contacts', () => {
    expect(parseAddressBook(null)).toEqual([])
  })
})

describe('the contacts the user added', () => {
  it('carries the id of a contact of the address book, not of an organisation one', () => {
    const [own, org] = parseAddressBook({
      contacts: [
        { id: 'c1', addressbook_id: 'ab', mxid: '@a:t', display_name: 'A' },
        { id: '@b:t', addressbook_id: '', mxid: '@b:t', display_name: 'B' }
      ]
    })
    expect(own?.contactId).toBe('c1')
    expect(org?.contactId).toBeUndefined()
  })
})

describe('parseInvitations', () => {
  it('tells pending, accepted and expired, the latest first', () => {
    const base = { medium: 'email', accessed: false, matrix_id: null }
    expect(
      parseInvitations(
        {
          invitations: [
            { ...base, id: '1', recipient: 'a@t', expiration: 5_000 },
            { ...base, id: '2', recipient: 'b@t', expiration: 1_000 },
            {
              ...base,
              id: '3',
              recipient: 'c@t',
              expiration: 1_000,
              accessed: true
            }
          ]
        },
        2_000
      ).map(invitation => [invitation.id, invitation.status])
    ).toEqual([
      ['3', 'accepted'],
      ['2', 'expired'],
      ['1', 'pending']
    ])
  })

  it('reads nothing from an answer without invitations', () => {
    expect(parseInvitations({}, 0)).toEqual([])
  })
})
