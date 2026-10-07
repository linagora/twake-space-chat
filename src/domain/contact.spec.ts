import {
  parseContact,
  parseContactMatches,
  parseInvitationTarget,
  parseAddressBook
} from './contact'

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

  it('is empty for an answer it does not understand', () => {
    expect(parseContactMatches(null)).toEqual([])
    expect(parseContactMatches({ matches: 'x' })).toEqual([])
  })
})

describe('parseInvitationTarget', () => {
  it('tells an e-mail address from a phone number', () => {
    expect(parseInvitationTarget(' friend@example.com ')).toEqual({
      contact: 'friend@example.com',
      medium: 'email'
    })
    expect(parseInvitationTarget('+33 6 12 34 56 78')).toEqual({
      contact: '+33612345678',
      medium: 'msisdn'
    })
  })

  it('refuses anything else', () => {
    expect(parseInvitationTarget('not a contact')).toBe(null)
    expect(parseInvitationTarget('a@b')).toBe(null)
    expect(parseInvitationTarget('')).toBe(null)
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
