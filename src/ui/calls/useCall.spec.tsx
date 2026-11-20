/** @jest-environment jsdom */
import { act, renderHook } from '@testing-library/react'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { makeCallControls } from '@/application/useCases/calls'
import { InMemoryCallMedia, InMemoryCalls } from '@/test/fakes/InMemoryCalls'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { chatPorts } from '@/test/fakes/chatPorts'

import { joinChoice, useCallMediaUpdates, useCallUpdates } from './useCall'

jest.mock('../chatAppContext', () => ({ useChatApp: () => ({}) }))
jest.mock('@/app/twakeSpace', () => ({ claimPage: () => undefined }))

function setUp(): {
  controls: ReturnType<typeof makeCallControls>
  calls: InMemoryCalls
  callMedia: InMemoryCallMedia
} {
  const calls = new InMemoryCalls()
  const callMedia = new InMemoryCallMedia()
  const controls = makeCallControls({
    calls,
    callMedia,
    ...chatPorts(new InMemoryChatRepository({ rooms: [] })),
    analytics: new InMemoryAnalytics()
  })
  return { controls, calls, callMedia }
}

describe('who draws again while a call goes on', () => {
  test('the lists of calls: when someone joins, never when someone speaks', () => {
    const { controls, calls, callMedia } = setUp()
    const render = jest.fn()
    renderHook(() => {
      render()
      useCallUpdates(controls)
    })
    render.mockClear()

    act(() => {
      callMedia.notifyChange()
    })
    expect(render).not.toHaveBeenCalled()

    act(() => {
      calls.notify()
    })
    expect(render).toHaveBeenCalledTimes(1)
  })

  test('the call itself: at each change of its media', () => {
    const { controls, callMedia } = setUp()
    const render = jest.fn()
    renderHook(() => {
      render()
      useCallMediaUpdates(controls)
    })
    render.mockClear()

    act(() => {
      callMedia.notifyChange()
    })

    expect(render).toHaveBeenCalledTimes(1)
  })
})

describe('how a call is joined when the user chose nothing', () => {
  test('the microphone on, the camera off (decision of 2026-11-16)', () => {
    // Every way in (button, ring) carries it: CallView no longer asks later
    expect(joinChoice()).toEqual(
      expect.objectContaining({ withMicrophone: true, withCamera: false })
    )
  })
})
