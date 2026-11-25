import { lazyCallMedia } from '@/adapters/livekit/lazyCallMedia'
import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { type CallMedia } from '@/application/ports/CallMedia'
import { type CallServerResult } from '@/application/ports/Calls'
import { DEFAULT_CALL_CHOICE } from '@/domain/call'
import { aRoom } from '@/test/builders'
import { InMemoryCallMedia, InMemoryCalls } from '@/test/fakes/InMemoryCalls'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { chatPorts } from '@/test/fakes/chatPorts'

import { makeCallControls } from './calls'

/*
 * Need of 2026-11-22 (perf bench: the first join of a call of a page takes
 * 763 ms): the code of the media is a lazy chunk, asked for only once the
 * call server gave its token. It must start loading as soon as the join
 * starts, beside the token request. A failure of that early load breaks
 * nothing more than before, and the media is still connected before the
 * user is announced (D25).
 */

/** Lets the promises already settled run. */
const settle = (): Promise<void> =>
  new Promise(resolve => {
    setTimeout(resolve, 0)
  })

/** A promise settled by hand. */
function held<T>(): { promise: Promise<T>; resolve: (value: T) => void } {
  const settled: { resolve: (value: T) => void } = { resolve: () => undefined }
  const promise = new Promise<T>(resolve => {
    settled.resolve = resolve
  })
  return {
    promise,
    resolve: value => {
      settled.resolve(value)
    }
  }
}

const setup = (
  load: () => Promise<CallMedia>
): {
  calls: InMemoryCalls
  controls: ReturnType<typeof makeCallControls>
} => {
  const calls = new InMemoryCalls()
  const repository = new InMemoryChatRepository({
    rooms: [aRoom({ id: '!team', name: 'team', kind: 'discussion' })]
  })
  const lazy = lazyCallMedia(load)
  const controls = makeCallControls({
    calls,
    // As the app wires it (`oneCallPerDevice` of wireChatApp): a copy of the
    // lazy media whose connection waits for the calls of the other accounts
    callMedia: {
      ...lazy,
      connect: async (...args) => {
        await Promise.resolve()
        return lazy.connect(...args)
      }
    },
    ...chatPorts(repository),
    analytics: new InMemoryAnalytics()
  })
  return { calls, controls }
}

const join = (
  controls: ReturnType<typeof makeCallControls>
): ReturnType<ReturnType<typeof makeCallControls>['join']> =>
  controls.join('!team', DEFAULT_CALL_CHOICE, false, 'pointer')

it('starts loading the code of the media while the call server is still asked for its token', async () => {
  const load = jest.fn(() => Promise.resolve(new InMemoryCallMedia()))
  const { calls, controls } = setup(load)
  const token = held<CallServerResult>()
  const answer = calls.fetchCallServer.bind(calls)
  calls.fetchCallServer = () => token.promise

  const joining = join(controls)
  await settle()

  expect(load).toHaveBeenCalledTimes(1)

  token.resolve(await answer('!team'))
  expect(await joining).toEqual({ ok: true })
  expect(load).toHaveBeenCalledTimes(1)
})

// Guards: what the early load must leave as it is (green before the change)
describe('with the code of the media asked for early', () => {
  it('a call server that refuses is still the error of the join when the code fails to load too', async () => {
    const load = jest.fn(() =>
      Promise.reject(new Error('Loading chunk failed'))
    )
    const { calls, controls } = setup(load)
    calls.serverError = 'token_refused'
    calls.serverStatus = 502

    expect(await join(controls)).toEqual({
      ok: false,
      error: 'token_refused',
      status: 502
    })
    expect(calls.joined).toEqual([])
  })

  it('a code that fails to load fails the connection, and nobody is announced', async () => {
    const load = jest.fn(() =>
      Promise.reject(new Error('Loading chunk failed'))
    )
    const { calls, controls } = setup(load)

    expect(await join(controls)).toEqual({
      ok: false,
      error: 'connection_failed'
    })
    expect(calls.joined).toEqual([])
    expect(controls.currentRoomId()).toBe(null)
  })

  it('a code that failed to load is asked for again by the next join', async () => {
    const load = jest
      .fn<Promise<CallMedia>, []>()
      .mockRejectedValueOnce(new Error('Loading chunk failed'))
      .mockResolvedValue(new InMemoryCallMedia())
    const { controls } = setup(load)
    await join(controls)
    await settle()

    expect(await join(controls)).toEqual({ ok: true })
  })

  it('nobody is announced while the code of the media still loads (D25)', async () => {
    const code = held<CallMedia>()
    const { calls, controls } = setup(() => code.promise)

    const joining = join(controls)
    await settle()

    expect(calls.joined).toEqual([])

    code.resolve(new InMemoryCallMedia())
    expect(await joining).toEqual({ ok: true })
    expect(calls.joined.map(joined => joined.roomId)).toEqual(['!team'])
  })
})
