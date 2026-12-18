import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { type CallChoice } from '@/domain/call'
import { aRoom } from '@/test/builders'
import { InMemoryCallMedia, InMemoryCalls } from '@/test/fakes/InMemoryCalls'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { chatPorts } from '@/test/fakes/chatPorts'

import { makeCallControls } from './calls'

const setup = (): {
  calls: InMemoryCalls
  callMedia: InMemoryCallMedia
  controls: ReturnType<typeof makeCallControls>
} => {
  const calls = new InMemoryCalls()
  const callMedia = new InMemoryCallMedia()
  const chatRepository = new InMemoryChatRepository({
    rooms: [aRoom({ id: '!team', name: '!team', kind: 'discussion' })]
  })
  return {
    calls,
    callMedia,
    controls: makeCallControls({
      calls,
      callMedia,
      ...chatPorts(chatRepository),
      analytics: new InMemoryAnalytics()
    })
  }
}

const join = (
  controls: ReturnType<typeof makeCallControls>,
  choice: CallChoice
): ReturnType<typeof controls.join> =>
  controls.join('!team', choice, false, 'pointer')

describe('callControls.join: the inputs of the choice', () => {
  it('connects with both inputs off, then opens the microphone the choice asks', async () => {
    const { callMedia, controls } = setup()

    const result = await join(controls, {
      withMicrophone: true,
      withCamera: false
    })

    expect(result).toEqual({ ok: true })
    expect(callMedia.connected?.choice).toEqual({
      withMicrophone: false,
      withCamera: false
    })
    expect(callMedia.toggles).toEqual(['microphone:true'])
  })

  it('never opens an input the choice leaves off', async () => {
    const { callMedia, controls } = setup()

    const result = await join(controls, {
      withMicrophone: false,
      withCamera: false
    })

    expect(result).toEqual({ ok: true })
    expect(callMedia.connected?.choice).toEqual({
      withMicrophone: false,
      withCamera: false
    })
    expect(callMedia.toggles).toEqual([])
  })

  it('opens the microphone before the camera', async () => {
    const { callMedia, controls } = setup()

    await join(controls, { withMicrophone: true, withCamera: true })

    expect(callMedia.connected?.choice).toEqual({
      withMicrophone: false,
      withCamera: false
    })
    expect(callMedia.toggles).toEqual(['microphone:true', 'camera:true'])
  })

  it('opens the camera alone when only it is asked', async () => {
    const { callMedia, controls } = setup()

    await join(controls, { withMicrophone: false, withCamera: true })

    expect(callMedia.toggles).toEqual(['camera:true'])
  })

  it('joins listen-only, announced, when the browser refuses the microphone', async () => {
    const { calls, callMedia, controls } = setup()
    callMedia.devicesRefused = true

    const result = await join(controls, {
      withMicrophone: true,
      withCamera: false
    })

    expect(result).toEqual({ ok: true })
    expect(calls.joined).toHaveLength(1)
    expect(controls.currentRoomId()).toBe('!team')
    expect(callMedia.toggles).toEqual(['microphone:true'])
  })

  it('still joins when the camera is refused, the microphone kept', async () => {
    const { calls, callMedia, controls } = setup()
    const setCamera = jest
      .spyOn(callMedia, 'setCamera')
      .mockResolvedValue(false)

    const result = await join(controls, {
      withMicrophone: true,
      withCamera: true
    })

    expect(result).toEqual({ ok: true })
    expect(calls.joined).toHaveLength(1)
    expect(callMedia.toggles).toEqual(['microphone:true'])
    expect(setCamera).toHaveBeenCalledWith(true)
  })

  it('opens no input when the media cannot connect', async () => {
    const { callMedia, controls } = setup()
    callMedia.connectError = 'connection_failed'

    const result = await join(controls, {
      withMicrophone: true,
      withCamera: true
    })

    expect(result).toEqual({ ok: false, error: 'connection_failed' })
    expect(callMedia.toggles).toEqual([])
  })
})
