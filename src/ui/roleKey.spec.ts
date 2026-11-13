import { roleKey } from './roleKey'

describe('roleKey', () => {
  it('says « Owner » of the owner, whoever created the room (D680)', () => {
    expect(roleKey({ isOwner: true, isCreator: false, role: 'admin' })).toBe(
      'permissions.owner'
    )
  })

  it('says « Admin » of an admin who is not the owner', () => {
    expect(roleKey({ isOwner: false, isCreator: false, role: 'admin' })).toBe(
      'permissions.admin'
    )
  })

  it('does not say « Owner » of the creator who is no longer the owner', () => {
    expect(roleKey({ isOwner: false, isCreator: true, role: 'admin' })).toBe(
      'permissions.admin'
    )
  })

  it('names a moderator and a member after their role', () => {
    expect(
      roleKey({ isOwner: false, isCreator: false, role: 'moderator' })
    ).toBe('permissions.moderator')
    expect(roleKey({ isOwner: false, isCreator: false, role: 'member' })).toBe(
      'permissions.member'
    )
  })
})
