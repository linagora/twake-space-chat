import {
  asksForAssistantConsent,
  isDirectRoom,
  isEncryptedConversation,
  isLandingRoom,
  mayPostIn,
  peerStateOf,
  splitsCallChat
} from './conversationView'
import type { Room } from './room'

const room = (over: Partial<Room> = {}): Room =>
  ({
    id: '!r:x',
    name: 'r',
    kind: 'discussion',
    isSpace: false,
    postPowerLevel: 0,
    ...over
  }) as Room

describe('isLandingRoom', () => {
  it.each([
    [{ isSpace: true }, false, true],
    [{ isSpace: true }, true, false],
    [{ isSpace: false }, false, false],
    [undefined, false, false]
  ])('%o embedded=%s -> %s', (r, embedded, expected) => {
    expect(isLandingRoom(r, embedded)).toBe(expected)
  })
})

describe('mayPostIn', () => {
  const base = {
    hasView: true,
    isLanding: false,
    replacedBy: null,
    room: room({ postPowerLevel: 50 }),
    ownPowerLevel: 50
  }
  it.each([
    ['the user may post', {}, true],
    ['not in the room', { hasView: false }, false],
    ['landing', { isLanding: true }, false],
    ['room upgraded', { replacedBy: '!new:x' }, false],
    ['power level too low', { ownPowerLevel: 49 }, false],
    ['room not listed', { room: undefined, ownPowerLevel: 0 }, true],
    ['permissions not loaded', { ownPowerLevel: undefined }, true]
  ])('%s', (_name, over, expected) => {
    expect(mayPostIn({ ...base, ...over })).toBe(expected)
  })
})

describe('isDirectRoom', () => {
  it.each([
    [room({ kind: 'direct' }), undefined, true],
    [room({ kind: 'discussion' }), '@a:x', false],
    [undefined, '@a:x', true],
    [undefined, undefined, false]
  ])('%o %s -> %s', (r, directUserId, expected) => {
    expect(isDirectRoom(r, directUserId)).toBe(expected)
  })
})

describe('peerStateOf', () => {
  const me = '@me:x'
  const base = {
    isDirect: true,
    hasMembers: true,
    ownUserId: me,
    ignoredUsers: [] as string[],
    members: [{ userId: me }, { userId: '@bob:x' }]
  }
  it('finds the peer', () => {
    expect(peerStateOf(base)).toEqual({
      peer: { userId: '@bob:x' },
      peerId: '@bob:x',
      isPeerBlocked: false,
      isPeerGone: false
    })
  })
  it('ignores an invited member', () => {
    const s = peerStateOf({
      ...base,
      members: [{ userId: me }, { userId: '@bob:x', isInvited: true }]
    })
    expect(s.peerId).toBeNull()
    expect(s.isPeerGone).toBe(false)
  })
  it('flags a blocked peer', () => {
    expect(
      peerStateOf({ ...base, ignoredUsers: ['@bob:x'] }).isPeerBlocked
    ).toBe(true)
  })
  it('flags a peer who left, once members are known', () => {
    const alone = { ...base, members: [{ userId: me }] }
    expect(peerStateOf(alone).isPeerGone).toBe(true)
    expect(peerStateOf({ ...alone, hasMembers: false }).isPeerGone).toBe(false)
    expect(peerStateOf({ ...alone, members: [] }).isPeerGone).toBe(false)
  })
  it('knows no peer outside a direct message', () => {
    expect(peerStateOf({ ...base, isDirect: false })).toEqual({
      peer: undefined,
      peerId: null,
      isPeerBlocked: false,
      isPeerGone: false
    })
  })
})

describe('splitsCallChat', () => {
  const base = {
    isInCall: true,
    isDirect: false,
    isVoice: false,
    mayPost: true
  }
  it.each([
    [{}, true],
    [{ isInCall: false }, false],
    [{ isDirect: true }, false],
    [{ isVoice: true }, false],
    [{ mayPost: false }, false]
  ])('%o -> %s', (over, expected) => {
    expect(splitsCallChat({ ...base, ...over })).toBe(expected)
  })
})

describe('encryption rules', () => {
  it.each([
    [{ isEncrypted: true, isSpace: false }, true],
    [{ isEncrypted: true, isSpace: true }, false],
    [{ isEncrypted: false, isSpace: false }, false],
    [undefined, false]
  ])('isEncryptedConversation %o -> %s', (r, expected) => {
    expect(isEncryptedConversation(r)).toBe(expected)
  })
  it.each([
    [{ isEncrypted: true, isSpace: false, kind: 'discussion' as const }, true],
    [{ isEncrypted: false, isSpace: false, kind: 'direct' as const }, true],
    [
      { isEncrypted: false, isSpace: false, kind: 'discussion' as const },
      false
    ],
    [undefined, false]
  ])('asksForAssistantConsent %o -> %s', (r, expected) => {
    expect(asksForAssistantConsent(r)).toBe(expected)
  })
})
