import {
  chooseCallEncryption,
  ENCRYPTED_KEY,
  isRoomCallMembership
} from './callEncryption'

const member = (
  createdAt: number,
  flag?: boolean
): { createdAt: number; content: Record<string, unknown> } => ({
  createdAt,
  content: flag === undefined ? {} : { [ENCRYPTED_KEY]: flag }
})

describe('chooseCallEncryption', () => {
  it('follows the oldest membership, whatever the order of the state', () => {
    expect(
      chooseCallEncryption([member(30, false), member(10, true), member(20)])
    ).toBe(true)
    expect(chooseCallEncryption([member(5, false), member(10, true)])).toBe(
      false
    )
  })

  it('skips a membership with no flag, and is null without any', () => {
    expect(chooseCallEncryption([member(1), member(2, true)])).toBe(true)
    expect(chooseCallEncryption([member(1)])).toBeNull()
  })
})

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
