import { aRoom } from '@/test/builders'

import { roomBadgeKind } from './roomBadgeKind'

// Clément, 2026-12-17: a forum room wore the badge of a group.
describe('roomBadgeKind', () => {
  it('a forum room has the forum badge, whether open to anyone or not', () => {
    expect(roomBadgeKind(aRoom({ isForum: true }))).toBe('forum')
    expect(roomBadgeKind(aRoom({ isForum: true, isOpenToAll: true }))).toBe(
      'forum'
    )
  })

  it('a space and a voice room keep their own badge', () => {
    expect(roomBadgeKind(aRoom({ isForum: true, isSpace: true }))).toBe('space')
    expect(roomBadgeKind(aRoom({ isForum: true, isVoice: true }))).toBe('voice')
  })

  it('the other rooms keep theirs', () => {
    expect(roomBadgeKind(aRoom())).toBe('channel')
    expect(roomBadgeKind(aRoom({ isOpenToAll: true }))).toBe('public')
  })
})
