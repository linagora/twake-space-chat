import { readArchive, withArchived } from './roomArchive'

const room = { name: 'Room', isDirect: false, leftAt: 1 }

describe('roomArchive', () => {
  it('reads only well-formed entries', () => {
    expect(
      readArchive({ rooms: [{ roomId: '!a', ...room }, { roomId: 3 }, null] })
    ).toEqual([{ roomId: '!a', ...room }])
    expect(readArchive(undefined)).toEqual([])
  })

  it('adds a room once, newest first, and drops it with null', () => {
    const first = withArchived([], '!a', room)
    const both = withArchived(first, '!b', room)
    expect(both.map(entry => entry.roomId)).toEqual(['!b', '!a'])
    expect(withArchived(both, '!a', room).map(entry => entry.roomId)).toEqual([
      '!a',
      '!b'
    ])
    expect(withArchived(both, '!a', null).map(entry => entry.roomId)).toEqual([
      '!b'
    ])
  })
})
