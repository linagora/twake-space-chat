import { aRoom } from '@/test/builders'

import { type Room } from './room'
import {
  arrangeRooms,
  parentSpaceOf,
  staysInTree,
  type SpaceNode
} from './spaceTree'

const room = (
  id: string,
  options: Partial<Pick<Room, 'isSpace' | 'kind' | 'parentSpaceIds'>> & {
    tag?: string | null
  } = {}
): { room: Room; tag?: string | null } => {
  const { tag, ...roomOptions } = options
  return { room: aRoom({ id, name: id, ...roomOptions }), tag }
}

/** `B2B[Child 1, Child 2[Task]]`: the ids of a tree, children in brackets. */
const shape = (nodes: readonly SpaceNode<{ room: Room }>[]): string =>
  nodes
    .map(
      node =>
        node.item.room.id +
        (node.children.length > 0 ? `[${shape(node.children)}]` : '')
    )
    .join(', ')

describe('arrangeRooms', () => {
  it('keeps the given order when pins are ignored, as in a search', () => {
    const arranged = arrangeRooms(
      [
        room('S', { isSpace: true }),
        room('A', { parentSpaceIds: ['S'] }),
        room('B', { parentSpaceIds: ['S'] }),
        room('C', { parentSpaceIds: ['S'], tag: 'favourite' })
      ],
      false
    )

    expect(shape(arranged.spaces)).toBe('S[A, B, C]')
  })

  it('lists a pinned channel first under its space', () => {
    const arranged = arrangeRooms([
      room('S', { isSpace: true }),
      room('A', { parentSpaceIds: ['S'] }),
      room('B', { parentSpaceIds: ['S'] }),
      room('C', { parentSpaceIds: ['S'], tag: 'favourite' })
    ])

    expect(shape(arranged.spaces)).toBe('S[C, A, B]')
  })

  it('keeps the given order between two pinned channels', () => {
    const arranged = arrangeRooms([
      room('S', { isSpace: true }),
      room('A', { parentSpaceIds: ['S'] }),
      room('B', { parentSpaceIds: ['S'], tag: 'favourite' }),
      room('C', { parentSpaceIds: ['S'] }),
      room('D', { parentSpaceIds: ['S'], tag: 'favourite' })
    ])

    expect(shape(arranged.spaces)).toBe('S[B, D, A, C]')
  })

  it('leaves the order alone when nothing is pinned', () => {
    const arranged = arrangeRooms([
      room('S', { isSpace: true }),
      room('B', { parentSpaceIds: ['S'] }),
      room('A', { parentSpaceIds: ['S'] })
    ])

    expect(shape(arranged.spaces)).toBe('S[B, A]')
  })

  it('puts each channel and sub-space under its space, in the order given', () => {
    const arranged = arrangeRooms([
      room('Child 2', { isSpace: true, parentSpaceIds: ['B2B'] }),
      room('B2B', { isSpace: true }),
      room('Task', { parentSpaceIds: ['Child 2'] }),
      room('Child 1', { isSpace: true, parentSpaceIds: ['B2B'] }),
      room('General'),
      room('Pierre', { kind: 'direct' })
    ])

    expect(shape(arranged.spaces)).toBe('B2B[Child 2[Task], Child 1]')
    expect(arranged.channels.map(item => item.room.id)).toEqual(['General'])
    expect(arranged.directs.map(item => item.room.id)).toEqual(['Pierre'])
  })

  it('shows on its own a room whose space the user is not in', () => {
    const arranged = arrangeRooms([
      room('Channel', { parentSpaceIds: ['!not-joined'] }),
      room('Sub', { isSpace: true, parentSpaceIds: ['!not-joined'] })
    ])

    expect(arranged.channels.map(item => item.room.id)).toEqual(['Channel'])
    expect(shape(arranged.spaces)).toBe('Sub')
  })

  it('places a room in two spaces once, under the first one', () => {
    const arranged = arrangeRooms([
      room('A', { isSpace: true }),
      room('B', { isSpace: true }),
      room('Shared', { parentSpaceIds: ['B', 'A'] })
    ])

    expect(shape(arranged.spaces)).toBe('A, B[Shared]')
  })

  it('shows spaces that hold each other once, without looping', () => {
    const arranged = arrangeRooms([
      room('A', { isSpace: true, parentSpaceIds: ['B'] }),
      room('B', { isSpace: true, parentSpaceIds: ['A'] })
    ])

    expect(shape(arranged.spaces)).toBe('A[B]')
  })
})

describe('staysInTree', () => {
  const tagged = (
    tag: string,
    options: Partial<Pick<Room, 'isSpace' | 'parentSpaceIds'>> = {}
  ): { room: Room; tag: string } => ({ ...room('r', options), tag })

  it('keeps a favourite or low priority space, so its channels keep their space', () => {
    expect(staysInTree(tagged('favourite', { isSpace: true }))).toBe(true)
    expect(staysInTree(tagged('low_priority', { isSpace: true }))).toBe(true)
  })

  it('keeps a favourite channel of a space, not a loose one nor a low priority one', () => {
    expect(staysInTree(tagged('favourite', { parentSpaceIds: ['S'] }))).toBe(
      true
    )
    expect(staysInTree(tagged('favourite'))).toBe(false)
    expect(staysInTree(tagged('low_priority', { parentSpaceIds: ['S'] }))).toBe(
      false
    )
  })
})

describe('parentSpaceOf', () => {
  it('names the space of a channel, nothing for a loose one', () => {
    const general = room('General', { parentSpaceIds: ['Space A'] })
    const loose = room('Loose')
    const items = [room('Space A', { isSpace: true }), general, loose]
    expect(parentSpaceOf(general, items)?.room.id).toBe('Space A')
    expect(parentSpaceOf(loose, items)).toBeUndefined()
  })
})
