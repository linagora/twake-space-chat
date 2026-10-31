import { clearRoomListCache } from './StorageRoomListCache'

describe('clearRoomListCache', () => {
  it('removes the room list an older version kept for the account', () => {
    const items = new Map([
      ['twake-chat.rooms:alice', '{"v":1,"rooms":[]}'],
      ['twake-chat.rooms:bob', '{"v":1,"rooms":[]}']
    ])

    clearRoomListCache({ removeItem: key => items.delete(key) }, 'alice')

    expect([...items.keys()]).toEqual(['twake-chat.rooms:bob'])
  })
})
