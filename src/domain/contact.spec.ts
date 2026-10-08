import { parseInvitationTarget } from './contact'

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
