import { canPost, computeRoomKind, type Room } from './room'

const makeRoom = (overrides: Partial<Room> = {}): Room => ({
  id: '!room:twake.app',
  name: 'General',
  kind: 'discussion',
  isSpace: false,
  postPowerLevel: 0,
  parentSpaceIds: ['!space:twake.app'],
  ...overrides
})

describe('computeRoomKind', () => {
  const inputs = {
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
})

describe('canPost', () => {
  const broadcast = makeRoom({ kind: 'broadcast', postPowerLevel: 50 })

  it('lets a moderator post in a broadcast channel', () => {
    expect(canPost(broadcast, 50)).toBe(true)
  })

  it('keeps a regular member read-only in a broadcast channel', () => {
    expect(canPost(broadcast, 0)).toBe(false)
  })

  it('lets a member post in a space, whose timeline is its channel', () => {
    expect(canPost(makeRoom({ isSpace: true }), 0)).toBe(true)
  })
})
