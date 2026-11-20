import { isRoomCallMembership } from './callEncryption'

describe('isRoomCallMembership', () => {
  it('counts the call of the room, in either form of the membership', () => {
    expect(isRoomCallMembership({ application: 'm.call', call_id: '' })).toBe(
      true
    )
    expect(isRoomCallMembership({})).toBe(true)
  })

  it('leaves out another RTC application, or another call of the room', () => {
    expect(isRoomCallMembership({ application: 'org.example.game' })).toBe(
      false
    )
    expect(isRoomCallMembership({ application: 'm.call', call_id: 'x' })).toBe(
      false
    )
  })
})
