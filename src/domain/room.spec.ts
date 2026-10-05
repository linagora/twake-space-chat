import { canPost, computeRoomKind, isChannel, type Room } from './room'

const makeRoom = (overrides: Partial<Room> = {}): Room => ({
  id: '!room:twake.app',
  name: 'General',
  kind: 'discussion',
  postPowerLevel: 0,
  parentSpaceIds: ['!space:twake.app'],
  ...overrides
})

describe('computeRoomKind', () => {
  const inputs = {
    isSpace: false,
    isDirect: false,
    postPowerLevel: 0,
    defaultUserPowerLevel: 0
  }

  it('is a discussion when every member can post', () => {
    expect(computeRoomKind(inputs)).toBe('discussion')
  })

  it('is a broadcast when posting needs more than the default level', () => {
    expect(computeRoomKind({ ...inputs, postPowerLevel: 50 })).toBe('broadcast')
  })

  it('stays a discussion when the default level is raised with it', () => {
    expect(
      computeRoomKind({
        ...inputs,
        postPowerLevel: 50,
        defaultUserPowerLevel: 50
      })
    ).toBe('discussion')
  })

  it('is direct even when posting is restricted', () => {
    expect(
      computeRoomKind({ ...inputs, isDirect: true, postPowerLevel: 50 })
    ).toBe('direct')
  })

  it('is a space before anything else', () => {
    expect(computeRoomKind({ ...inputs, isSpace: true, isDirect: true })).toBe(
      'space'
    )
  })
})

describe('isChannel', () => {
  it('is true for a discussion or a broadcast inside a space', () => {
    expect(isChannel(makeRoom())).toBe(true)
    expect(isChannel(makeRoom({ kind: 'broadcast' }))).toBe(true)
  })

  it('is false for a room outside any space', () => {
    expect(isChannel(makeRoom({ parentSpaceIds: [] }))).toBe(false)
  })

  it('is false for a sub-space and a direct room', () => {
    expect(isChannel(makeRoom({ kind: 'space' }))).toBe(false)
    expect(isChannel(makeRoom({ kind: 'direct' }))).toBe(false)
  })
})

describe('canPost', () => {
  const broadcast = makeRoom({ kind: 'broadcast', postPowerLevel: 50 })

  it('lets a moderator post in a broadcast channel', () => {
    expect(canPost(broadcast, 50)).toBe(true)
  })

  it('keeps a regular member read-only in a broadcast channel', () => {
    expect(canPost(broadcast, 0)).toBe(false)
  })

  it('never allows posting in a space', () => {
    expect(canPost(makeRoom({ kind: 'space' }), 100)).toBe(false)
  })
})
