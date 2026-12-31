import { type RoomList } from '@/application/ports/RoomList'
import {
  type RoomListChanges,
  type RoomListFeed,
  type RoomListRow,
  type RoomListVersion
} from '@/application/ports/RoomListFeed'
import { NO_FLAGS } from '@/domain/readState'
import { aRoom } from '@/test/builders'

import { makeFetchRoomList } from './fetchRoomList'
import { keepRoomList } from './keepRoomList'

const row = (id: string, lastActivityAt = 1): RoomListRow => ({
  item: { room: aRoom({ id }), lastActivityAt, lastMessage: null },
  readState: { roomId: id, state: null, flags: NO_FLAGS }
})

function setUp(): {
  list: RoomList
  asked: (RoomListVersion | null)[]
  answer: (changes: Omit<RoomListChanges, 'version'>, version: string) => void
} {
  const asked: (RoomListVersion | null)[] = []
  const waiting: ((changes: RoomListChanges) => void)[] = []
  const feed: RoomListFeed = {
    fetchRoomListChanges: since => {
      asked.push(since)
      return new Promise(resolve => waiting.push(resolve))
    }
  }
  return {
    list: keepRoomList(feed as RoomList & RoomListFeed),
    asked,
    answer: (changes, version) => {
      const [source = '', revision] = version.split(':')
      waiting.shift()?.({
        version: { source, revision: Number(revision) },
        ...changes
      })
    }
  }
}

const tick = (): Promise<void> => new Promise(resolve => setImmediate(resolve))
const idsOf = async (
  items: ReturnType<RoomList['fetchRoomList']>
): Promise<string[]> => (await items).map(({ room }) => room.id)

describe('keepRoomList', () => {
  it('asks once for the readers of one tick, then only what changed since', async () => {
    const { list, asked, answer } = setUp()
    const [a, b] = [row('!a'), row('!b')]
    const items = list.fetchRoomList()
    const states = list.fetchRoomReadStates()
    await tick()
    answer({ rows: [a, b], roomIds: ['!a', '!b'] }, 'w:1')
    expect(await items).toEqual([a.item, b.item])
    expect(await states).toEqual([a.readState, b.readState])

    const again = list.fetchRoomList()
    await tick()
    const newer = row('!b', 2)
    answer({ rows: [newer] }, 'w:2')
    const [first, second] = await again

    expect(first).toBe(a.item)
    expect(second).toBe(newer.item)
    expect(asked).toEqual([null, { source: 'w', revision: 1 }])
  })

  it('asks again for a reader that comes after the question was sent', async () => {
    const { list, asked, answer } = setUp()
    const first = list.fetchRoomList()
    await tick()
    const second = list.fetchRoomList()
    await tick()
    expect(asked).toHaveLength(2)

    answer({ rows: [row('!a', 1)], roomIds: ['!a'] }, 'w:1')
    answer({ rows: [row('!a', 2)], roomIds: ['!a'] }, 'w:2')

    expect((await first)[0]?.lastActivityAt).toBe(1)
    expect((await second)[0]?.lastActivityAt).toBe(2)
  })

  it('drops a room that left the list, and follows its order', async () => {
    const { list, answer } = setUp()
    const first = list.fetchRoomList()
    await tick()
    answer({ rows: [row('!a'), row('!b')], roomIds: ['!a', '!b'] }, 'w:1')
    await first

    const second = list.fetchRoomList()
    await tick()
    answer({ rows: [row('!c')], roomIds: ['!c', '!b'] }, 'w:2')

    expect(await idsOf(second)).toEqual(['!c', '!b'])
  })

  it('starts again from nothing with another worker', async () => {
    const { list, answer } = setUp()
    const first = list.fetchRoomList()
    await tick()
    answer({ rows: [row('!a')], roomIds: ['!a'] }, 'old:9')
    await first

    const second = list.fetchRoomList()
    await tick()
    answer({ rows: [row('!b')], roomIds: ['!b'] }, 'new:1')

    expect(await idsOf(second)).toEqual(['!b'])
  })

  it('gives the failure to its readers, and asks again', async () => {
    const fetchRoomListChanges = jest
      .fn<Promise<RoomListChanges>, []>()
      .mockRejectedValueOnce(new Error('account_not_running'))
      .mockResolvedValueOnce({
        version: { source: 'w', revision: 1 },
        rows: [row('!a')],
        roomIds: ['!a']
      })
    const list = keepRoomList({ fetchRoomListChanges } as never)

    await expect(list.fetchRoomList()).rejects.toThrow('account_not_running')
    expect(await idsOf(list.fetchRoomList())).toEqual(['!a'])
  })

  it.each([
    ['without contact names', new Map<string, string>()],
    ['with contact names', new Map([['@bob:t', 'Bob']])]
  ])(
    'keeps the entry of a room the worker did not send again, %s',
    async (_, names) => {
      const { list, answer } = setUp()
      const fetchRoomList = makeFetchRoomList({
        chatRepository: { fetchSyncState: () => Promise.resolve('ready') },
        roomList: list,
        accountPrefs: {
          fetchDeletedChats: () => Promise.resolve({})
        },
        contactNames: () => Promise.resolve(names)
      })
      const first = fetchRoomList()
      await tick()
      answer(
        { rows: [row('!a', 1), row('!b', 2)], roomIds: ['!a', '!b'] },
        'w:1'
      )
      const before = await first

      const second = fetchRoomList()
      await tick()
      answer({ rows: [row('!a', 3)] }, 'w:2')
      const after = await second

      expect(after.map(entry => entry.room.id)).toEqual(['!a', '!b'])
      expect(after[1]).toBe(before[0])
      expect(after[0]).not.toBe(before[1])
    }
  )
})
