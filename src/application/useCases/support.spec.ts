import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'

import { makeOpenSupport } from './support'

const SUPPORT = '@support:localhost'

describe('open support', () => {
  it('opens the direct room with the support contact', async () => {
    const analytics = new InMemoryAnalytics()
    const roomManagement = new InMemoryRoomManagement()
    const open = makeOpenSupport({
      supportContact: SUPPORT,
      roomManagement,
      analytics
    })

    expect(await open('pointer')).toEqual({
      ok: true,
      roomId: `!dm-${SUPPORT}`
    })
    expect(roomManagement.directWith).toEqual([SUPPORT])
    expect(analytics.events).toEqual([
      { name: 'support_opened', input: 'pointer' }
    ])
  })

  it('tracks the failure', async () => {
    const analytics = new InMemoryAnalytics()
    const roomManagement = new InMemoryRoomManagement()
    roomManagement.failWith('request_failed')
    const open = makeOpenSupport({
      supportContact: SUPPORT,
      roomManagement,
      analytics
    })

    expect(await open('keyboard')).toEqual({
      ok: false,
      error: 'request_failed'
    })
    expect(analytics.events.at(-1)).toEqual({
      name: 'support_open_failed',
      errorCode: 'request_failed'
    })
  })
})
