import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { DEFAULT_CALL_CHOICE } from '@/domain/call'
import { aRoom } from '@/test/builders'
import { InMemoryCallMedia, InMemoryCalls } from '@/test/fakes/InMemoryCalls'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { chatPorts } from '@/test/fakes/chatPorts'

import { makeCallControls } from './calls'

/*
 * Need (#1115, Clément 2026-11-16): blur the camera background in video
 * calls, from the arrow of the camera and from the screen before the call; the
 * choice (none, light blur, strong blur: the strengths of Meet) is kept by
 * this browser for the next calls. The event names the effect only.
 */
const setup = (): {
  callMedia: InMemoryCallMedia
  analytics: InMemoryAnalytics
  controls: ReturnType<typeof makeCallControls>
} => {
  const callMedia = new InMemoryCallMedia()
  const analytics = new InMemoryAnalytics()
  const repository = new InMemoryChatRepository({
    rooms: [aRoom({ id: '!team', name: 'team', kind: 'discussion' })]
  })
  const controls = makeCallControls({
    calls: new InMemoryCalls(),
    callMedia,
    ...chatPorts(repository),
    analytics
  })
  return { callMedia, analytics, controls }
}

describe('call controls: the background of the camera', () => {
  it('asks the media for the effect in a call, and tracks which one, nothing else', async () => {
    const { callMedia, analytics, controls } = setup()
    await controls.join('!team', DEFAULT_CALL_CHOICE, false, 'pointer')

    expect(await controls.setBackgroundEffect('blur-strong', 'keyboard')).toBe(
      true
    )

    expect(callMedia.backgrounds).toEqual(['blur-strong'])
    expect(analytics.events.at(-1)).toEqual({
      name: 'call_background_changed',
      effect: 'blur-strong',
      input: 'keyboard'
    })
  })

  it('works on the screen before the call: the choice is kept for the join', async () => {
    const { callMedia, controls } = setup()

    expect(await controls.setBackgroundEffect('blur-light', 'pointer')).toBe(
      true
    )

    expect(callMedia.backgroundEffect()).toBe('blur-light')
  })

  it('turns the effect off', async () => {
    const { callMedia, analytics, controls } = setup()
    await controls.setBackgroundEffect('blur-light', 'pointer')

    await controls.setBackgroundEffect('none', 'pointer')

    expect(callMedia.backgroundEffect()).toBe('none')
    expect(analytics.events.at(-1)).toMatchObject({
      name: 'call_background_changed',
      effect: 'none'
    })
  })

  it('says so when the browser refuses it', async () => {
    const { callMedia, controls } = setup()
    callMedia.backgroundRefused = true

    expect(await controls.setBackgroundEffect('blur-light', 'pointer')).toBe(
      false
    )
    expect(callMedia.backgroundEffect()).toBe('none')
  })
})
