import { type AssistantConsent } from './assistantConsent'
import {
  type AddContactFacts,
  type AssistantFacts,
  type WaitingFacts,
  assistantOfferIn,
  hasAssistantIn,
  isAwaitingRoom,
  isCardInlineIn,
  isDirectRoom,
  isEmptyConversation,
  isEncryptedConversation,
  isLandingRoom,
  matchPlaceOf,
  mayPostIn,
  offersAddContact,
  peerStateOf,
  roomNameOf,
  splitsCallChat
} from './conversationView'
import type { Room } from './room'
import {
  ADMIN_LEVEL,
  NO_PERMISSIONS,
  type RoomPermissions
} from './roomManagement'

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
})

describe('isAwaitingRoom: no empty state while the room or its messages come', () => {
  const shown: WaitingFacts = {
    isOutside: false,
    isPending: false,
    hasRoom: true,
    isSettled: true,
    messageCount: 1,
    isSyncReady: true,
    isLanding: false
  }
  const roomComing = { hasRoom: false, isSettled: false }
  const messagesComing = { messageCount: 0, isSyncReady: false }
  it.each([
    ['a room read, with its messages', {}, false],
    ['its view still loading', { isPending: true }, true],
    ['the room not come, the sync not settled', roomComing, true],
    ['a room that never came once settled', { hasRoom: false }, false],
    ['the room read before the sync settled', { isSettled: false }, false],
    ['no message yet, first sync running', messagesComing, true],
    ['no message, the sync done: a new chat', { messageCount: 0 }, false],
    ['messages already in, first sync running', { isSyncReady: false }, false],
    ['the card of a space', { ...messagesComing, isLanding: true }, false]
  ])('%s -> %s', (_name, over, expected) => {
    expect(isAwaitingRoom({ ...shown, ...over })).toBe(expected)
  })
  it.each([
    ['its view loading', { isPending: true }],
    ['the room not come', roomComing],
    ['its messages not come', messagesComing]
  ])('waits for nothing in a room the user is not in: %s', (_name, over) => {
    expect(isAwaitingRoom({ ...shown, ...over, isOutside: true })).toBe(false)
  })
})

describe('isEmptyConversation (D513)', () => {
  it.each([
    [0, false, true],
    [0, true, false],
    [1, false, false],
    [2, true, false]
  ])('%i messages, a file going up: %s -> %s', (count, outgoing, expected) => {
    expect(isEmptyConversation(count, outgoing)).toBe(expected)
  })
})

describe('roomNameOf: the most precise name known, never an empty one', () => {
  it.each([
    [[{ name: 'View' }, { name: 'List' }], 'View'],
    [[undefined, null, { name: 'Preview' }], 'Preview'],
    [[{ name: '' }, {}, { name: 'List' }], 'List'],
    [[undefined, { name: '' }, null], undefined],
    [[], undefined]
  ])('%o -> %s', (sources, expected) => {
    expect(roomNameOf(sources)).toBe(expected)
  })

  it('leaves out the id that stands in for the name of a room', () => {
    const sources = [undefined, { name: '!a:x' }]

    expect(roomNameOf(sources, '!a:x')).toBe(undefined)
    expect(roomNameOf([...sources, { name: 'List' }], '!a:x')).toBe('List')
  })
})

const ME = '@me:x'
const PEER = '@peer:x'
const BOT = '@bot_me:x'
const OWNER: RoomPermissions = {
  ...NO_PERMISSIONS,
  canInvite: true,
  ownPowerLevel: ADMIN_LEVEL
}
const person = (
  userId: string,
  over: { isBot?: boolean; isInvited?: boolean } = {}
): { userId: string; isBot: boolean; isInvited: boolean } => ({
  userId,
  isBot: false,
  isInvited: false,
  ...over
})
const NO_CONSENT: AssistantConsent = { requests: [], answers: [] }
const REQUEST = { assistantId: BOT, requesterId: ME, at: 10 }
const asked: AssistantConsent = { requests: [REQUEST], answers: [] }
const answered = (accepted: boolean): AssistantConsent => ({
  requests: [REQUEST],
  answers: [{ assistantId: BOT, userId: PEER, accepted, at: 20 }]
})

describe('assistantOfferIn: the owner of an encrypted room asks for their assistant (D128, D132, D142, D553)', () => {
  const owner: AssistantFacts = {
    isEncrypted: true,
    myBotId: BOT,
    permissions: OWNER,
    members: [person(ME), person(PEER)],
    consent: NO_CONSENT
  }
  it.each([
    ['nothing asked yet', {}, 'invite'],
    ['the user has no assistant', { myBotId: null }, null],
    [
      'a room in the clear: the listener reads it',
      { isEncrypted: false },
      null
    ],
    ['permissions not read yet', { permissions: undefined }, null],
    [
      'a member who may not invite',
      { permissions: { ...OWNER, canInvite: false } },
      null
    ],
    [
      'a moderator, not the owner',
      { permissions: { ...OWNER, ownPowerLevel: ADMIN_LEVEL - 1 } },
      null
    ],
    [
      'the assistant already joined',
      { members: [person(ME), person(PEER), person(BOT, { isBot: true })] },
      null
    ],
    [
      'the assistant already invited',
      { members: [person(ME), person(PEER), person(BOT, { isInvited: true })] },
      null
    ],
    ['asked, the other member not answered', { consent: asked }, 'pending'],
    ['asked and accepted: it comes', { consent: answered(true) }, null]
  ])('%s -> %s', (_name, over, expected) => {
    expect(assistantOfferIn({ ...owner, ...over })).toBe(expected)
  })
  it('waits for no yes of a bot of the room (D142)', () => {
    const members = [
      person(ME),
      person(PEER),
      person('@bot_other:x', { isBot: true })
    ]
    expect(
      assistantOfferIn({ ...owner, members, consent: answered(true) })
    ).toBeNull()
  })
})

describe('hasAssistantIn: the mark of an assistant reading along', () => {
  const members = [person(ME), person(PEER)]
  it.each([
    ['the room says so', { hasAssistant: true }, NO_CONSENT, members, true],
    ['the room says no', { hasAssistant: false }, NO_CONSENT, members, false],
    ['a room not listed', undefined, NO_CONSENT, members, false],
    [
      'an assistant asked for and joined',
      undefined,
      asked,
      [...members, person(BOT, { isBot: true })],
      true
    ],
    [
      'an assistant asked for, only invited',
      { hasAssistant: false },
      asked,
      [...members, person(BOT, { isInvited: true })],
      false
    ],
    ['an assistant asked for, not there', undefined, asked, members, false]
  ])('%s -> %s', (_name, room, consent, roomMembers, expected) => {
    expect(hasAssistantIn(room, consent, roomMembers)).toBe(expected)
  })
})

describe('offersAddContact: the band to add the other person of a direct message', () => {
  const facts: AddContactFacts = {
    isDirect: true,
    peerId: PEER,
    ownUserId: ME,
    isPeerBlocked: false,
    isEmbedded: false,
    isAssistantRoom: false,
    hasView: true
  }
  it.each([
    ['a direct message with someone', {}, true],
    ['a channel', { isDirect: false }, false],
    ['nobody else in it', { peerId: null }, false],
    ['the user alone with themselves', { peerId: ME }, false],
    ['a blocked person', { isPeerBlocked: true }, false],
    ['inside Twake Space', { isEmbedded: true }, false],
    ['the room of the own assistant', { isAssistantRoom: true }, false],
    ['a room the user is not in', { hasView: false }, false]
  ])('%s -> %s', (_name, over, expected) => {
    expect(offersAddContact({ ...facts, ...over })).toBe(expected)
  })
})

describe('matchPlaceOf: the message a link led to, among those found, newest first', () => {
  const found = ['c', 'b', 'a']
  it.each([
    [
      'the newest found',
      found,
      'c',
      { index: 0, hasOlder: true, hasNewer: false }
    ],
    [
      'one in the middle',
      found,
      'b',
      { index: 1, hasOlder: true, hasNewer: true }
    ],
    [
      'the oldest found',
      found,
      'a',
      { index: 2, hasOlder: false, hasNewer: true }
    ],
    [
      'none shown yet: older is the newest',
      found,
      null,
      { index: -1, hasOlder: true, hasNewer: false }
    ],
    [
      'a message not found',
      found,
      'x',
      { index: -1, hasOlder: true, hasNewer: false }
    ],
    [
      'the only one found',
      ['a'],
      'a',
      { index: 0, hasOlder: false, hasNewer: false }
    ],
    ['nothing found', [], null, { index: -1, hasOlder: false, hasNewer: false }]
  ])('%s', (_name, ids, focus, expected) => {
    expect(matchPlaceOf(ids, focus)).toEqual(expected)
  })
})

describe('isCardInlineIn', () => {
  it.each([
    ['nothing in the timeline: centred over it', 0, false, false],
    ['one room line: under it', 1, false, true],
    ['several room lines: under them', 2, false, true],
    ['only the link to the older room: under it', 0, true, true],
    ['room lines and the link to the older room', 3, true, true]
  ])('%s', (_name, lineCount, hasPredecessor, expected) => {
    expect(isCardInlineIn(lineCount, hasPredecessor)).toBe(expected)
  })
})
