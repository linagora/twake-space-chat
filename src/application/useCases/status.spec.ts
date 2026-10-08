import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { type Presence } from '@/application/ports/Presence'
import { MAX_STATUS_LENGTH } from '@/domain/text'

import { makeSetStatus } from './status'

/** A presence that keeps what it is given, or fails. */
const makePresence = (
  fails = false
): Presence & { saved: (string | null)[] } => {
  const saved: (string | null)[] = []
  return {
    saved,
    fetchStatus: () => Promise.resolve(null),
    fetchPresence: () => Promise.resolve(null),
    subscribe: () => () => undefined,
    saveStatus: text => {
      saved.push(text)
      return Promise.resolve(
        fails ? { ok: false, error: 'request_failed' } : { ok: true }
      )
    }
  }
}

describe('setStatus', () => {
  it('saves the status trimmed, and tracks it without its text', async () => {
    const presence = makePresence()
    const analytics = new InMemoryAnalytics()

    const result = await makeSetStatus({ presence, analytics })(
      '  In a meeting  ',
      'keyboard'
    )

    expect(result).toEqual({ ok: true })
    expect(presence.saved).toEqual(['In a meeting'])
    expect(analytics.events).toEqual([
      { name: 'status_set', isCleared: false, input: 'keyboard' }
    ])
  })

  it('clears a blank status, and cuts a long one', async () => {
    const presence = makePresence()
    const setStatus = makeSetStatus({
      presence,
      analytics: new InMemoryAnalytics()
    })

    await setStatus('   ', 'pointer')
    await setStatus('x'.repeat(MAX_STATUS_LENGTH + 10), 'pointer')

    expect(presence.saved).toEqual([null, 'x'.repeat(MAX_STATUS_LENGTH)])
  })

  it('tracks a failure', async () => {
    const analytics = new InMemoryAnalytics()

    const result = await makeSetStatus({
      presence: makePresence(true),
      analytics
    })(null, 'pointer')

    expect(result).toEqual({ ok: false, error: 'request_failed' })
    expect(analytics.events).toContainEqual({
      name: 'status_set_failed',
      errorCode: 'request_failed'
    })
  })
})
