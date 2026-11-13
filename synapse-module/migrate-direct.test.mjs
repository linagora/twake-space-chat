import assert from 'node:assert/strict'
import { test } from 'node:test'

import { classify, mergeDirect, pickCanonical } from './migrate-direct.mjs'

const ME = '@alice:example.com'
const YOU = '@bob:example.com'
const member = (user, membership = 'join', content = {}) => ({
  type: 'm.room.member',
  state_key: user,
  sender: user,
  content: { membership, ...content }
})
const create = (content = {}) => ({
  type: 'm.room.create',
  state_key: '',
  sender: ME,
  content
})
const joinRules = (rule = 'invite') => ({
  type: 'm.room.join_rules',
  state_key: '',
  content: { join_rule: rule }
})
const plain = () => [create(), joinRules(), member(ME), member(YOU)]
const history = (over = {}) => ({
  everHadThirdMember: false,
  originalInviteIsDirect: false,
  messageCount: 10,
  ...over
})
const kindOf = (state, h = history()) => classify(state, h).kind

test('a room whose original invite was a direct one is safe (A)', () => {
  const r = classify(plain(), history({ originalInviteIsDirect: true }))
  assert.equal(r.kind, 'A')
  assert.equal(typeof r.reason, 'string')
})

test('an unmarked, unnamed, invite-only room of exactly two people is B', () => {
  assert.equal(kindOf(plain()), 'B')
})

test('one joined and one still invited is B', () => {
  const s = [create(), joinRules(), member(ME), member(YOU, 'invite')]
  assert.equal(kindOf(s), 'B')
})

test('an encrypted room of two is not skipped', () => {
  const s = [
    ...plain(),
    { type: 'm.room.encryption', state_key: '', content: {} }
  ]
  assert.equal(kindOf(s), 'B')
})

test('every skip carries a reason', () => {
  const r = classify(plain(), history({ everHadThirdMember: true }))
  assert.equal(r.kind, 'skip')
  assert.ok(r.reason && typeof r.reason === 'string')
})

for (const type of ['m.room.name', 'm.room.topic', 'm.room.avatar']) {
  test(`a room with ${type} is a group: skip`, () => {
    const content =
      type === 'm.room.avatar'
        ? { url: 'mxc://x/y' }
        : { name: 'x', topic: 'x' }
    assert.equal(kindOf([...plain(), { type, state_key: '', content }]), 'skip')
  })
}

test('a space is skipped', () => {
  const s = [create({ type: 'm.space' }), joinRules(), member(ME), member(YOU)]
  assert.equal(kindOf(s), 'skip')
})

test('a room under a space is skipped', () => {
  const s = [
    ...plain(),
    {
      type: 'm.space.parent',
      state_key: '!s:example.com',
      content: { via: ['example.com'] }
    }
  ]
  assert.equal(kindOf(s), 'skip')
})

test('a room typed by the app (app.twake.chat.*) is skipped', () => {
  const s = [
    create({ 'app.twake.chat.page': true }),
    joinRules(),
    member(ME),
    member(YOU)
  ]
  assert.equal(kindOf(s), 'skip')
})

test('a room with a bot is skipped', () => {
  for (const bot of ['@bot_helper:example.com', '@hermes_x:example.com']) {
    const s = [create(), joinRules(), member(ME), member(bot)]
    assert.equal(kindOf(s), 'skip', bot)
  }
})

test('a room that ever had a third member is skipped', () => {
  assert.equal(kindOf(plain(), history({ everHadThirdMember: true })), 'skip')
})

test('three people now: skip', () => {
  const s = [...plain(), member('@carol:example.com')]
  assert.equal(kindOf(s), 'skip')
})

test('one member left: skip', () => {
  const s = [create(), joinRules(), member(ME), member(YOU, 'leave')]
  assert.equal(kindOf(s), 'skip')
})

test('a public room of two is skipped', () => {
  const s = [create(), joinRules('public'), member(ME), member(YOU)]
  assert.equal(kindOf(s), 'skip')
})

test('a room already in m.direct is skipped', () => {
  // assumption: the caller reports it in history.alreadyDirect
  assert.equal(kindOf(plain(), history({ alreadyDirect: true })), 'skip')
})

test('the busiest room of a pair is canonical', () => {
  const a = { roomId: '!a', messageCount: 5, lastTs: 900 }
  const b = { roomId: '!b', messageCount: 50, lastTs: 100 }
  const { canonical, others } = pickCanonical([a, b])
  assert.equal(canonical.roomId, '!b')
  assert.deepEqual(
    others.map(r => r.roomId),
    ['!a']
  )
})

test('on equal message counts the most recent room is canonical', () => {
  const a = { roomId: '!a', messageCount: 7, lastTs: 100 }
  const b = { roomId: '!b', messageCount: 7, lastTs: 200 }
  const { canonical, others } = pickCanonical([a, b])
  assert.equal(canonical.roomId, '!b')
  assert.deepEqual(
    others.map(r => r.roomId),
    ['!a']
  )
})

test('a single room is its own canonical, no others', () => {
  const a = { roomId: '!a', messageCount: 1, lastTs: 1 }
  const { canonical, others } = pickCanonical([a])
  assert.equal(canonical.roomId, '!a')
  assert.deepEqual(others, [])
})

test('the order of the input does not change the canonical room', () => {
  const rooms = [
    { roomId: '!a', messageCount: 3, lastTs: 3 },
    { roomId: '!b', messageCount: 9, lastTs: 1 },
    { roomId: '!c', messageCount: 9, lastTs: 2 }
  ]
  assert.equal(pickCanonical(rooms).canonical.roomId, '!c')
  assert.equal(pickCanonical([...rooms].reverse()).canonical.roomId, '!c')
  assert.equal(pickCanonical(rooms).others.length, 2)
})

test('mergeDirect adds the room under the other user', () => {
  assert.deepEqual(mergeDirect({}, YOU, ['!a'], []), { [YOU]: ['!a'] })
})

test('mergeDirect keeps other users and other rooms', () => {
  const cur = { [YOU]: ['!old'], '@carol:example.com': ['!c'] }
  const out = mergeDirect(cur, YOU, ['!a'], [])
  assert.deepEqual(out['@carol:example.com'], ['!c'])
  assert.deepEqual([...out[YOU]].sort(), ['!a', '!old'])
})

test('mergeDirect adds no duplicate', () => {
  const out = mergeDirect({ [YOU]: ['!a'] }, YOU, ['!a', '!a'], [])
  assert.deepEqual(out[YOU], ['!a'])
})

test('mergeDirect removes the given rooms only', () => {
  const out = mergeDirect(
    { [YOU]: ['!empty', '!keep'] },
    YOU,
    ['!a'],
    ['!empty']
  )
  assert.deepEqual([...out[YOU]].sort(), ['!a', '!keep'])
})

test('mergeDirect is idempotent', () => {
  const cur = { [YOU]: ['!empty'], '@c:example.com': ['!c'] }
  const once = mergeDirect(cur, YOU, ['!a'], ['!empty'])
  const twice = mergeDirect(once, YOU, ['!a'], ['!empty'])
  assert.deepEqual(twice, once)
})

test('mergeDirect does not mutate its input', () => {
  const cur = { [YOU]: ['!old'] }
  const snapshot = structuredClone(cur)
  mergeDirect(cur, YOU, ['!a'], ['!old'])
  assert.deepEqual(cur, snapshot)
})
