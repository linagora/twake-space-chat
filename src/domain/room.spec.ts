import { aRoom } from '@/test/builders'

import { canBeListenedTo, canPost, computeRoomKind, type Room } from './room'

const makeRoom = (overrides: Partial<Room> = {}): Room =>
  aRoom({ parentSpaceIds: ['!space:twake.app'], ...overrides })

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

describe('canBeListenedTo', () => {
  it('is true for a space and a clear room of a space (D74)', () => {
    expect(canBeListenedTo(makeRoom())).toBe(true)
    expect(
      canBeListenedTo(makeRoom({ isSpace: true, parentSpaceIds: [] }))
    ).toBe(true)
  })

  it('is false for a direct chat, an encrypted room or a loose room', () => {
    expect(canBeListenedTo(makeRoom({ kind: 'direct' }))).toBe(false)
    expect(canBeListenedTo(makeRoom({ isEncrypted: true }))).toBe(false)
    expect(canBeListenedTo(makeRoom({ parentSpaceIds: [] }))).toBe(false)
  })
})
