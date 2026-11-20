import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { aRoom } from '@/test/builders'
import { InMemoryCallMedia, InMemoryCalls } from '@/test/fakes/InMemoryCalls'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { chatPorts } from '@/test/fakes/chatPorts'

import { makeCallControls } from './calls'

/*
 * Review finding of 2026-11-17. The browser's permission prompt can stay
 * unanswered for a long time (first call, Firefox asks every time). The user
 * must be announced in the call (membership sent, session set) BEFORE the
 * inputs are opened, so nobody keeps ringing for someone who is waiting on a
 * prompt; the join resolves once the inputs have been tried, a refusal
 * leaving the call listen-only (result ok).
 */
const both = { withMicrophone: true, withCamera: true }

const setup = (): {
  calls: InMemoryCalls
  callMedia: InMemoryCallMedia
  controls: ReturnType<typeof makeCallControls>
  steps: string[]
} => {
  const calls = new InMemoryCalls()
  const callMedia = new InMemoryCallMedia()
  const chatRepository = new InMemoryChatRepository({
    rooms: [aRoom({ id: '!team', name: '!team', kind: 'discussion' })]
  })
  const steps: string[] = []
  const connect = callMedia.connect.bind(callMedia)
  jest.spyOn(callMedia, 'connect').mockImplementation(async (s, c) => {
    steps.push('connect')
    return connect(s, c)
  })
  const saveJoin = calls.saveJoin.bind(calls)
  jest.spyOn(calls, 'saveJoin').mockImplementation(async (...args) => {
    steps.push('announce')
    return saveJoin(...args)
  })
  const setMicrophone = callMedia.setMicrophone.bind(callMedia)
  jest.spyOn(callMedia, 'setMicrophone').mockImplementation(async on => {
    steps.push('microphone')
    return setMicrophone(on)
  })
  const setCamera = callMedia.setCamera.bind(callMedia)
  jest.spyOn(callMedia, 'setCamera').mockImplementation(async on => {
    steps.push('camera')
    return setCamera(on)
  })
  return {
    calls,
    callMedia,
    steps,
    controls: makeCallControls({
      calls,
      callMedia,
      ...chatPorts(chatRepository),
      analytics: new InMemoryAnalytics()
    })
  }
}

/** Lets every already-resolved promise chain run, no timer involved. */
const flush = async (): Promise<void> => {
  for (let i = 0; i < 100; i += 1) await Promise.resolve()
}

describe('callControls.join: announced before the inputs open', () => {
  it('announces the user while the microphone prompt is still unanswered', async () => {
    const { calls, callMedia, controls } = setup()
    jest
      .spyOn(callMedia, 'setMicrophone')
      .mockImplementation(() => new Promise<boolean>(() => undefined))
    let isDone = false

    void controls.join('!team', both, false, 'pointer').then(() => {
      isDone = true
      return isDone
    })
    await flush()

    expect(calls.joined).toHaveLength(1)
    expect(controls.currentRoomId()).toBe('!team')
    expect(isDone).toBe(false)
  })

  it('connects, announces, then opens the microphone, then the camera', async () => {
    const { controls, steps } = setup()

    const result = await controls.join('!team', both, false, 'pointer')

    expect(result).toEqual({ ok: true })
    expect(steps).toEqual(['connect', 'announce', 'microphone', 'camera'])
  })

  it('resolves only after the inputs have been tried', async () => {
    const { callMedia, controls } = setup()
    let answer: (granted: boolean) => void = () => undefined
    jest.spyOn(callMedia, 'setMicrophone').mockImplementation(
      () =>
        new Promise<boolean>(resolve => {
          answer = resolve
        })
    )
    let result: unknown = null

    void controls.join('!team', both, false, 'pointer').then(r => {
      result = r
      return r
    })
    await flush()
    expect(result).toBeNull()
    answer(true)
    await flush()

    expect(result).toEqual({ ok: true })
  })

  it('stays in the call, result ok, when the microphone is refused after the announcement', async () => {
    const { calls, callMedia, controls } = setup()
    callMedia.devicesRefused = true

    const result = await controls.join('!team', both, false, 'pointer')

    expect(result).toEqual({ ok: true })
    expect(calls.joined).toHaveLength(1)
    expect(controls.currentRoomId()).toBe('!team')
  })

  it('stays in the call when opening an input fails after the announcement', async () => {
    const { calls, callMedia, controls } = setup()
    jest.spyOn(callMedia, 'setMicrophone').mockResolvedValue(false)
    jest.spyOn(callMedia, 'setCamera').mockResolvedValue(false)

    const result = await controls.join('!team', both, false, 'pointer')

    expect(result).toEqual({ ok: true })
    expect(calls.joined).toHaveLength(1)
    expect(controls.currentRoomId()).toBe('!team')
  })

  it('announces nobody and opens nothing when the media cannot connect', async () => {
    const { calls, callMedia, controls, steps } = setup()
    callMedia.connectError = 'connection_failed'

    const result = await controls.join('!team', both, false, 'pointer')

    expect(result).toEqual({ ok: false, error: 'connection_failed' })
    expect(calls.joined).toHaveLength(0)
    expect(steps).toEqual(['connect'])
  })
})
