import { orderSpaceChildren } from './spaceChildrenOrder'

const SPACE = '!space'

function hierarchy(
  children: readonly { id: string; order?: unknown; ts?: number }[]
): Parameters<typeof orderSpaceChildren>[0] {
  return [
    {
      room_id: SPACE,
      children_state: children.map(child => ({
        state_key: child.id,
        origin_server_ts: child.ts ?? 0,
        content: { via: ['server'], order: child.order }
      }))
    },
    ...children.map(child => ({ room_id: child.id, children_state: [] }))
  ]
}

const idsOf = (
  children: readonly { id: string; order?: unknown; ts?: number }[]
): string[] =>
  orderSpaceChildren(hierarchy(children), SPACE).map(room => room.room_id)

describe('orderSpaceChildren (spec, Ordering of children within a space)', () => {
  it('puts a valid order first, by code point, then the others by time', () => {
    expect(
      idsOf([
        { id: '!late', ts: 2 },
        { id: '!early', ts: 1 },
        { id: '!tilde', order: '~', ts: 3 },
        { id: '!blank', order: ' ', ts: 4 }
      ])
    ).toEqual(['!blank', '!tilde', '!early', '!late'])
  })

  it('breaks a tie by time, then by room id', () => {
    expect(
      idsOf([
        { id: '!b', order: 'a', ts: 1 },
        { id: '!a', order: 'a', ts: 1 },
        { id: '!first', order: 'a', ts: 0 }
      ])
    ).toEqual(['!first', '!a', '!b'])
  })

  it('treats an invalid order as none', () => {
    expect(
      idsOf([
        { id: '!long', order: 'x'.repeat(51), ts: 3 },
        { id: '!accent', order: 'é', ts: 2 },
        { id: '!number', order: 1, ts: 1 },
        { id: '!valid', order: 'z', ts: 4 }
      ])
    ).toEqual(['!valid', '!number', '!accent', '!long'])
  })

  it('leaves the space itself out', () => {
    expect(idsOf([{ id: '!a' }])).toEqual(['!a'])
  })
})
