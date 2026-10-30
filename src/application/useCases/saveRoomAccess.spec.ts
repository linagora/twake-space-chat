import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'

import { makeSaveRoomAccess } from './roomManagement'

describe('makeSaveRoomAccess (D516)', () => {
  const setUp = (): {
    roomManagement: InMemoryRoomManagement
    analytics: InMemoryAnalytics
    save: ReturnType<typeof makeSaveRoomAccess>
  } => {
    const roomManagement = new InMemoryRoomManagement()
    const analytics = new InMemoryAnalytics()
    const save = makeSaveRoomAccess({ roomManagement, analytics })
    return { roomManagement, analytics, save }
  }

  it('saves the change and tracks it', async () => {
    const { roomManagement, analytics, save } = setUp()

    await expect(
      save('!r:t', { joinRule: 'public', isListed: true }, 'pointer')
    ).resolves.toEqual({ ok: true })

    expect(roomManagement.accessSaves).toEqual([
      { roomId: '!r:t', joinRule: 'public', isListed: true }
    ])
    expect(analytics.events).toContainEqual({
      name: 'room_settings_saved',
      roomId: '!r:t',
      field: 'access',
      input: 'pointer'
    })
  })

  it('refuses Public and the directory for an encrypted room', async () => {
    const { roomManagement, save } = setUp()
    roomManagement.encryptedRooms.push('!r:t')

    await expect(save('!r:t', { isListed: true }, 'pointer')).resolves.toEqual({
      ok: false,
      error: 'encrypted'
    })
    await expect(save('!r:t', { isListed: false }, 'pointer')).resolves.toEqual(
      { ok: true }
    )
  })
})
