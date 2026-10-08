import { computeRole, isRoomOwner, parseMatrixUserId } from './roomManagement'

describe('parseMatrixUserId', () => {
  it('reads a Matrix id typed by hand, port included', () => {
    expect(parseMatrixUserId(' @bob:twake.app ')).toBe('@bob:twake.app')
    expect(parseMatrixUserId('@bob:localhost:8448')).toBe('@bob:localhost:8448')
  })

  it('refuses a name, an e-mail or an id without server', () => {
    expect(parseMatrixUserId('bob')).toBe(null)
    expect(parseMatrixUserId('bob@twake.app')).toBe(null)
    expect(parseMatrixUserId('@bob')).toBe(null)
  })
})

describe('computeRole', () => {
  it('names the levels the way clients show them', () => {
    expect(computeRole(100)).toBe('admin')
    expect(computeRole(50)).toBe('moderator')
    expect(computeRole(0)).toBe('member')
  })
})

describe('isRoomOwner', () => {
  const permissions = {
    canInvite: true,
    canRemove: true,
    canEditSettings: true,
    canAddChildren: true,
    ownPowerLevel: 100
  }

  it('is the member at the top level who may invite', () => {
    expect(isRoomOwner(permissions)).toBe(true)
    expect(isRoomOwner({ ...permissions, ownPowerLevel: 50 })).toBe(false)
    expect(isRoomOwner({ ...permissions, canInvite: false })).toBe(false)
  })
})
