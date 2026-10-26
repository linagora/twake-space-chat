import { toRoomLines, type RoomEvent, type RoomLine } from './roomLine'

const ev = (
  id: string,
  at: number,
  kind: RoomEvent['kind'],
  actorId = '@alice:x',
  targetId?: string
): RoomEvent => ({
  id,
  at,
  kind,
  actorId,
  actorName: actorId,
  ...(targetId ? { targetId, targetName: targetId } : {})
})

const lines = (
  events: RoomEvent[],
  messageTimes: number[] = [],
  deleted = {}
): RoomLine[] => toRoomLines(events, messageTimes, '@listener:x', deleted, '!r')

describe('toRoomLines', () => {
  it('merges an invitation accepted at once into one « added »', () => {
    const result = lines([
      ev('1', 1, 'invited', '@alice:x', '@bob:x'),
      ev('2', 2, 'joined', '@bob:x', '@bob:x')
    ])
    expect(result.map(line => line.kind)).toEqual(['added'])
  })

  it('keeps an invitation and a join apart when something is in between', () => {
    const result = lines([
      ev('1', 1, 'invited', '@alice:x', '@bob:x'),
      ev('2', 2, 'joined', '@carol:x', '@carol:x'),
      ev('3', 3, 'joined', '@bob:x', '@bob:x')
    ])
    const group = result[0]
    expect(group?.kind === 'group' && group.lines.map(l => l.kind)).toEqual([
      'invited',
      'joined',
      'joined'
    ])
  })

  it('hides the listener, the bots and the bridge of Space', () => {
    const result = lines([
      ev('1', 1, 'invited', '@alice:x', '@listener:x'),
      ev('2', 2, 'joined', '@bot_alice:x', '@bot_alice:x'),
      ev('3', 3, 'joined', '@hermes_demo:x', '@hermes_demo:x'),
      ev('4', 4, 'invited', '@twakespace:x', '@bob:x'),
      ev('5', 5, 'left', '@bob:x', '@bob:x')
    ])
    expect(result.map(line => line.id)).toEqual(['5'])
  })

  it('folds a run of changes and leaves the creation alone', () => {
    const result = lines([
      ev('c', 0, 'created'),
      ev('1', 1, 'joined', '@a:x', '@a:x'),
      ev('2', 2, 'joined', '@b:x', '@b:x'),
      ev('3', 3, 'left', '@c:x', '@c:x')
    ])
    expect(result.map(line => line.kind)).toEqual(['created', 'group'])
    const group = result[1]
    expect(group?.kind === 'group' && group.lines).toHaveLength(3)
  })

  it('does not fold across a message', () => {
    const result = lines(
      [
        ev('1', 1, 'joined', '@a:x', '@a:x'),
        ev('2', 2, 'joined', '@b:x', '@b:x'),
        ev('3', 4, 'joined', '@c:x', '@c:x')
      ],
      [3]
    )
    expect(result.map(line => line.kind)).toEqual([
      'joined',
      'joined',
      'joined'
    ])
  })

  it('hides what the deletion of the chat covers', () => {
    const result = lines([ev('1', 5, 'created'), ev('2', 20, 'left')], [], {
      '!r': { before_ts: 10 }
    })
    expect(result.map(line => line.id)).toEqual(['2'])
  })
})

describe('the creation', () => {
  it('swallows the join of the creator', () => {
    const result = toRoomLines(
      [ev('c', 0, 'created'), ev('j', 1, 'joined', '@alice:x', '@alice:x')],
      [],
      null,
      {},
      '!r'
    )
    expect(result.map(line => line.id)).toEqual(['c'])
  })
})
