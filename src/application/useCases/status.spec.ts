import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { type Presence } from '@/application/ports/Presence'
import { MAX_STATUS_LENGTH, type StatusPreset } from '@/domain/text'

import { makeSetPreset, makeSetStatus } from './status'

/** A presence that keeps what it is given, or fails. */
const makePresence = (
  fails = false
): Presence & { saved: (string | null)[]; presets: StatusPreset[] } => {
  const saved: (string | null)[] = []
  const presets: StatusPreset[] = []
  return {
    saved,
    presets,
    fetchStatus: () => Promise.resolve(null),
    fetchPresence: () => Promise.resolve(null),
    syncDoNotDisturb: () => Promise.resolve(),
    subscribe: () => () => undefined,
    subscribeShown: () => () => undefined,
    subscribeFocus: () => () => undefined,
    saveStatus: text => {
      saved.push(text)
      return Promise.resolve(
        fails ? { ok: false, error: 'request_failed' } : { ok: true }
      )
    },
    savePreset: preset => {
      presets.push(preset)
      return Promise.resolve({ ok: true })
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

describe('setPreset', () => {
  it('saves the preset alone, and tracks it', async () => {
    const presence = makePresence()
    const analytics = new InMemoryAnalytics()

    await makeSetPreset({ presence, analytics })('dnd', 'pointer')

    expect(presence.presets).toEqual(['dnd'])
    expect(analytics.events).toEqual([
      { name: 'status_preset_set', preset: 'dnd', input: 'pointer' }
    ])
  })

  it('tells the preset with the status', async () => {
    const analytics = new InMemoryAnalytics()

    await makeSetStatus({ presence: makePresence(), analytics })(
      'Back at 2',
      'pointer',
      'away'
    )

    expect(analytics.events).toEqual([
      { name: 'status_set', isCleared: false, input: 'pointer', preset: 'away' }
    ])
  })
})
