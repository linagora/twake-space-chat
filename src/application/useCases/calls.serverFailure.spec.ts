import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { type CallError, DEFAULT_CALL_CHOICE } from '@/domain/call'
import { aRoom } from '@/test/builders'
import { FakeCallFrame } from '@/test/fakes/FakeCallFrame'
import { InMemoryCallMedia, InMemoryCalls } from '@/test/fakes/InMemoryCalls'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { chatPorts } from '@/test/fakes/chatPorts'

import { makeCallControls } from './calls'

/*
 * Issue #1245 (D757): a call server that refuses the call says its HTTP
 * status to the user, « (error 502) », so the next report names the cause.
 * The status the port gives (`CallServerResult.status`, D703) must therefore
 * come out of `join` with the error, for the native call and for the call in
 * the frame of Meet. Nothing changes for the other failures nor for a call
 * that starts.
 */
const setup = (): {
  calls: InMemoryCalls
  analytics: InMemoryAnalytics
  controls: ReturnType<typeof makeCallControls>
} => {
  const calls = new InMemoryCalls()
  const analytics = new InMemoryAnalytics()
  const repository = new InMemoryChatRepository({
    rooms: [aRoom({ id: '!team', name: 'team', kind: 'discussion' })]
  })
  const controls = makeCallControls({
    calls,
    callMedia: new InMemoryCallMedia(),
    ...chatPorts(repository),
    analytics,
    meetUrl: 'https://meet.test',
    callFrame: new FakeCallFrame()
  })
  return { calls, analytics, controls }
}

const join = (
  controls: ReturnType<typeof makeCallControls>,
  inFrame: boolean
): ReturnType<ReturnType<typeof makeCallControls>['join']> =>
  controls.join(
    '!team',
    DEFAULT_CALL_CHOICE,
    false,
    'pointer',
    undefined,
    inFrame
  )

describe.each([
  ['a native call', false],
  ['a call in the frame of Meet', true]
])('joining %s', (_label, inFrame) => {
  it('gives the HTTP status with the refusal of the call server', async () => {
    const { calls, controls } = setup()
    calls.serverError = 'token_refused'
    calls.serverStatus = 502

    expect(await join(controls, inFrame)).toEqual({
      ok: false,
      error: 'token_refused',
      status: 502
    })
    expect(controls.currentRoomId()).toBe(null)
  })

  it.each(['token_timeout', 'connection_failed', 'token_bad_response'])(
    'gives « %s » as the call server said it',
    async error => {
      const { calls, controls } = setup()
      calls.serverError = error as CallError

      expect(await join(controls, inFrame)).toEqual({ ok: false, error })
    }
  )

  it('still says no_focus when the homeserver announces no call server', async () => {
    const { calls, controls } = setup()
    calls.focusUrl = null

    expect(await join(controls, inFrame)).toEqual({
      ok: false,
      error: 'no_focus'
    })
  })
})

it('still counts the refusal under its code alone, without the status', async () => {
  const { calls, analytics, controls } = setup()
  calls.serverError = 'token_refused'
  calls.serverStatus = 502

  await join(controls, false)

  expect(
    analytics.events.filter(event => event.name === 'call_failed')
  ).toEqual([
    { name: 'call_failed', roomId: '!team', errorCode: 'token_refused' }
  ])
})

it('still joins when the call server gives the call', async () => {
  const { controls } = setup()

  expect(await join(controls, false)).toEqual({ ok: true })
  expect(controls.currentRoomId()).toBe('!team')
})
