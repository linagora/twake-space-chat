import { type Room } from './room'
import { arrangeRooms, type SpaceNode } from './spaceTree'

const room = (
  id: string,
  options: Partial<Pick<Room, 'isSpace' | 'kind' | 'parentSpaceIds'>> = {}
): { room: Room } => ({
  room: {
    id,
    name: id,
    kind: 'discussion',
    isSpace: false,
    postPowerLevel: 0,
    parentSpaceIds: [],
    ...options
  }
})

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
