import { ROOM_LIST_CACHE_VERSION } from '@/domain/extensions'

import { StorageRoomListCache } from './StorageRoomListCache'

function makeStorage(): Storage {
  const data = new Map<string, string>()
  return {
    getItem: key => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
    removeItem: key => void data.delete(key)
  } as Storage
}

describe('StorageRoomListCache', () => {
  it('reads back what it wrote', () => {
    const cache = new StorageRoomListCache(makeStorage(), 'alice')
    cache.write([{ id: '!a:x' }] as never)
    expect(cache.read()).toEqual([{ id: '!a:x' }])
  })

  it('ignores the bare array of before the version', () => {
    const storage = makeStorage()
    storage.setItem('twake-chat.rooms:alice', JSON.stringify([{ id: '!a:x' }]))
    expect(new StorageRoomListCache(storage, 'alice').read()).toBeNull()
  })

  it('ignores a list of another version', () => {
    const storage = makeStorage()
    storage.setItem(
      'twake-chat.rooms:alice',
      JSON.stringify({ v: ROOM_LIST_CACHE_VERSION + 1, rooms: [] })
    )
    expect(new StorageRoomListCache(storage, 'alice').read()).toBeNull()
  })

  it('ignores damaged content without throwing', () => {
    const storage = makeStorage()
    storage.setItem('twake-chat.rooms:alice', '{nope')
    expect(new StorageRoomListCache(storage, 'alice').read()).toBeNull()
    storage.setItem('twake-chat.rooms:alice', '{"v":1,"rooms":"x"}')
    expect(new StorageRoomListCache(storage, 'alice').read()).toBeNull()
  })
})
