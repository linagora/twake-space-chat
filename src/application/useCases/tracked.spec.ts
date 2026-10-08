import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'

import { tracked } from './tracked'

const action = { name: 'room_left', roomId: '!r', input: 'pointer' } as const

describe('tracked', () => {
  it('tracks the action, then the failure with its error code', async () => {
    const analytics = new InMemoryAnalytics()

    const result = await tracked(
      analytics,
      action,
      () => Promise.resolve({ ok: false as const, error: 'request_failed' }),
      errorCode => ({ name: 'room_leave_failed', roomId: '!r', errorCode })
    )

    expect(result).toEqual({ ok: false, error: 'request_failed' })
    expect(analytics.events).toEqual([
      action,
      { name: 'room_leave_failed', roomId: '!r', errorCode: 'request_failed' }
    ])
  })

  it('tracks the success only when asked to', async () => {
    const analytics = new InMemoryAnalytics()
    const run = (): Promise<{ ok: true }> => Promise.resolve({ ok: true })
    const failure = (errorCode: string): never => {
      throw new Error(errorCode)
    }

    await tracked(analytics, action, run, failure)
    await tracked(analytics, action, run, failure, () => ({
      name: 'call_joined',
      roomId: '!r'
    }))

    expect(analytics.events).toEqual([
      action,
      action,
      { name: 'call_joined', roomId: '!r' }
    ])
  })
})
