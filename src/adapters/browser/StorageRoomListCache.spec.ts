/** @jest-environment jsdom */
import { LAST_ROOMS_MAX, type LastRooms } from '@/domain/lastRooms'

import { readRoomListCache, writeRoomListCache } from './StorageLastRooms'
import { clearRoomListCache, openRoomListCache } from './StorageRoomListCache'

const last = (count: number): LastRooms => ({
  view: 'all',
  isFramed: false,
  sections: [
    {
      title: 'Groups',
      rooms: Array.from({ length: count }, (_, index) => ({
        id: `!${String(index)}`,
        name: `Room ${String(index)}`
      }))
    },
    { rooms: [{ id: '!last', name: 'Last' }] }
  ]
})
const KEY = 'twake-chat.rooms:'

describe('the room list kept for the next load', () => {
  beforeEach(() => {
    localStorage.clear()
    openRoomListCache(localStorage, 'alice')
    openRoomListCache(localStorage, 'bob')
  })

  it('gives each account its own list back', () => {
    writeRoomListCache('alice', last(2))

    expect(readRoomListCache('alice')).toEqual(last(2))
    expect(readRoomListCache('bob')).toBeNull()
  })

  it('keeps the first rows alone', () => {
    writeRoomListCache('alice', last(LAST_ROOMS_MAX + 300))

    const kept = readRoomListCache('alice')?.sections ?? []
    expect(kept).toHaveLength(1)
    expect(kept[0]?.rooms).toHaveLength(LAST_ROOMS_MAX)
  })

  it('removes the list of an older version, which held the previews', () => {
    localStorage.setItem(`${KEY}alice`, '{"v":1,"rooms":[]}')
    expect(readRoomListCache('alice')).toBeNull()

    openRoomListCache(localStorage, 'alice')

    expect(localStorage.getItem(`${KEY}alice`)).toBeNull()
  })

  it.each(['{', '{"v":2}', '{"v":2,"last":{"view":"all","sections":[{}]}}'])(
    'reads %s as no list',
    damaged => {
      localStorage.setItem(`${KEY}alice`, damaged)
      expect(readRoomListCache('alice')).toBeNull()
    }
  )

  it('is cleared with its account, and not written again by the page that leaves it', () => {
    writeRoomListCache('alice', last(1))
    writeRoomListCache('bob', last(1))

    clearRoomListCache(localStorage, 'alice')
    writeRoomListCache('alice', last(1))

    expect(readRoomListCache('alice')).toBeNull()
    expect(readRoomListCache('bob')).toEqual(last(1))

    openRoomListCache(localStorage, 'alice')
    writeRoomListCache('alice', last(1))
    expect(readRoomListCache('alice')).toEqual(last(1))
  })
})
