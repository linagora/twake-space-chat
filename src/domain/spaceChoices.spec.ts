import { aRoom } from '@/test/builders'

import { type Room } from './room'
import { NO_PERMISSIONS } from './roomManagement'
import { buildSpaceChoices, canMoveToSpace } from './spaceChoices'

// « Move to a Space » (editing a room): the spaces and sub-spaces the room can
// go to, as a tree read from `parentSpaceIds`, where the user may add children

const space = (id: string, parentSpaceIds: string[] = []): Room =>
  aRoom({ id, name: id, isSpace: true, parentSpaceIds })

const everywhere = (): boolean => true

describe('buildSpaceChoices', () => {
  it('lists spaces with their sub-spaces under them, one level deeper', () => {
    const rooms = [
      space('!b', ['!a']),
      space('!a'),
      space('!c'),
      space('!b2', ['!b'])
    ]

    const choices = buildSpaceChoices(rooms, {
      roomId: '!room',
      canAddChildren: everywhere
    })

    expect(choices.map(c => [c.room.id, c.depth])).toEqual([
      ['!a', 0],
      ['!b', 1],
      ['!b2', 2],
      ['!c', 0]
    ])
  })

  it('offers only the spaces where the user may add children, a sub-space keeping its depth', () => {
    const rooms = [space('!a'), space('!b', ['!a']), space('!c')]

    const choices = buildSpaceChoices(rooms, {
      roomId: '!room',
      canAddChildren: id => id !== '!a'
    })

    expect(choices.map(c => [c.room.id, c.depth])).toEqual([
      ['!b', 1],
      ['!c', 0]
    ])
  })

  it('never lists a channel, a direct chat, or the room itself', () => {
    const rooms = [
      aRoom({ id: '!channel', parentSpaceIds: ['!a'] }),
      aRoom({ id: '!dm', kind: 'direct' }),
      space('!a'),
      space('!me', ['!a'])
    ]

    const choices = buildSpaceChoices(rooms, {
      roomId: '!me',
      canAddChildren: everywhere
    })

    expect(choices.map(c => c.room.id)).toEqual(['!a'])
  })

  it('marks the current parent of the room', () => {
    const rooms = [space('!a'), space('!b', ['!a'])]
    const room = aRoom({ id: '!room', parentSpaceIds: ['!b'] })

    const choices = buildSpaceChoices([...rooms, room], {
      roomId: '!room',
      canAddChildren: everywhere
    })

    expect(choices.map(c => [c.room.id, c.isCurrent])).toEqual([
      ['!a', false],
      ['!b', true]
    ])
  })

  it('ends on spaces that hold each other', () => {
    const rooms = [space('!a', ['!b']), space('!b', ['!a'])]

    const choices = buildSpaceChoices(rooms, {
      roomId: '!room',
      canAddChildren: everywhere
    })

    expect(choices.map(c => c.room.id).sort()).toEqual(['!a', '!b'])
  })

  it('starts a cycle of spaces at its first, the other one under it, each listed once', () => {
    const rooms = [space('!a', ['!b']), space('!b', ['!a'])]

    const choices = buildSpaceChoices(rooms, {
      roomId: '!room',
      canAddChildren: everywhere
    })

    expect(choices.map(c => [c.room.id, c.depth])).toEqual([
      ['!a', 0],
      ['!b', 1]
    ])
  })

  it('is empty without any space', () => {
    expect(
      buildSpaceChoices([aRoom()], {
        roomId: '!room',
        canAddChildren: everywhere
      })
    ).toEqual([])
  })
})

describe('canMoveToSpace', () => {
  const group = aRoom({ id: '!g' })
  const editor = { ...NO_PERMISSIONS, canEditSettings: true }

  it('is true for a group, a channel or a Broadcast page the user may edit', () => {
    expect(canMoveToSpace(group, editor)).toBe(true)
    expect(canMoveToSpace(aRoom({ kind: 'broadcast' }), editor)).toBe(true)
    expect(canMoveToSpace(aRoom({ isPage: true }), editor)).toBe(true)
  })

  it('is false for a direct chat and a space', () => {
    expect(canMoveToSpace(aRoom({ kind: 'direct' }), editor)).toBe(false)
    expect(canMoveToSpace(aRoom({ isSpace: true }), editor)).toBe(false)
  })

  it('is false for a room managed by Twake Space', () => {
    expect(canMoveToSpace(group, { ...editor, isManagedBySpace: true })).toBe(
      false
    )
  })

  it('is false for a Broadcast page managed by Twake Space', () => {
    expect(
      canMoveToSpace(aRoom({ isPage: true }), {
        ...editor,
        isManagedBySpace: true
      })
    ).toBe(false)
  })

  it('is false when the user cannot edit the settings of the room', () => {
    expect(canMoveToSpace(group, NO_PERMISSIONS)).toBe(false)
    expect(canMoveToSpace(aRoom({ isPage: true }), NO_PERMISSIONS)).toBe(false)
  })
})
