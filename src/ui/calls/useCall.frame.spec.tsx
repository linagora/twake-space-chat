/** @jest-environment jsdom */
import { act, renderHook } from '@testing-library/react'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { makeCallControls } from '@/application/useCases/calls'
import { DEFAULT_CALL_CHOICE } from '@/domain/call'
import { aRoom } from '@/test/builders'
import { FakeCallFrame } from '@/test/fakes/FakeCallFrame'
import { InMemoryCallMedia, InMemoryCalls } from '@/test/fakes/InMemoryCalls'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { chatPorts } from '@/test/fakes/chatPorts'

import {
  useCallRoomId,
  useFrameRoomId,
  useFrameState,
  useIsInCall
} from './useCall'

// While the frame of Meet opens, the user is not yet in the call for the
// controls (`currentRoomId` is null), but the screens already show the call:
// the room of the call shows its slot, the page does not say "no call" for a
// moment and then show the call (D657, D660: `frameState`, `frameRoomId`).

const mockApp: { current: { calls: { callControls: unknown } } } = {
  current: { calls: { callControls: null } }
}
jest.mock('../chatAppContext', () => ({
  useChatApp: () => ({ app: mockApp.current, accountKey: 'a' })
}))
jest.mock('@/app/twakeSpace', () => ({ claimPage: () => undefined }))

const flush = (): Promise<void> =>
  new Promise(resolve => {
    setTimeout(resolve, 0)
  })

function setUp(): {
  controls: ReturnType<typeof makeCallControls>
  frame: FakeCallFrame
  startInFrame: (roomId: string) => Promise<void>
} {
  const frame = new FakeCallFrame()
  const controls = makeCallControls({
    calls: new InMemoryCalls(),
    callMedia: new InMemoryCallMedia(),
    ...chatPorts(
      new InMemoryChatRepository({
        rooms: [
          aRoom({ id: '!team', name: '!team', kind: 'discussion' }),
          aRoom({ id: '!other', name: '!other', kind: 'discussion' })
        ]
      })
    ),
    analytics: new InMemoryAnalytics(),
    callFrame: frame,
    meetUrl: 'https://meet.test'
  })
  mockApp.current = { calls: { callControls: controls } }
  return {
    controls,
    frame,
    startInFrame: async roomId => {
      void controls.join(
        roomId,
        DEFAULT_CALL_CHOICE,
        false,
        'pointer',
        undefined,
        true
      )
      await act(flush)
    }
  }
}

describe('the room of the call while its frame opens', () => {
  it('is the room of the frame, not null', async () => {
    const { startInFrame, controls } = setUp()
    const { result } = renderHook(() => useCallRoomId())
    expect(result.current).toBeNull()

    await startInFrame('!team')

    expect(controls.frameState()).toBe('opening')
    expect(result.current).toBe('!team')
  })

  it('is that room for the screen of the room, and no other', async () => {
    const { startInFrame } = setUp()
    const team = renderHook(() => useIsInCall('!team'))
    const other = renderHook(() => useIsInCall('!other'))

    await startInFrame('!team')

    expect(team.result.current).toBe(true)
    expect(other.result.current).toBe(false)
  })

  it('stays the room once the user is in', async () => {
    const { startInFrame, frame } = setUp()
    const { result } = renderHook(() => useCallRoomId())
    await startInFrame('!team')

    await act(async () => {
      frame.joined()
      await flush()
    })

    expect(result.current).toBe('!team')
  })

  it('goes back to no call when the opening is cancelled', async () => {
    const { startInFrame, controls } = setUp()
    const { result } = renderHook(() => useCallRoomId())
    const inRoom = renderHook(() => useIsInCall('!team'))
    await startInFrame('!team')

    await act(async () => {
      await controls.leave('pointer')
    })

    expect(result.current).toBeNull()
    expect(inRoom.result.current).toBe(false)
  })

  it('says in what state the frame is, drawing again at each change', async () => {
    const { startInFrame, frame } = setUp()
    const { result } = renderHook(() => useFrameState())
    expect(result.current).toBe('none')

    await startInFrame('!team')
    expect(result.current).toBe('opening')

    await act(async () => {
      frame.joined()
      await flush()
    })
    expect(result.current).toBe('in')

    await act(async () => {
      frame.left()
      await flush()
    })
    expect(result.current).toBe('none')
  })

  it('names the room of the frame, null without one', async () => {
    const { startInFrame, frame } = setUp()
    const { result } = renderHook(() => useFrameRoomId())
    expect(result.current).toBeNull()

    await startInFrame('!team')
    expect(result.current).toBe('!team')

    await act(async () => {
      frame.joined()
      await flush()
    })
    expect(result.current).toBe('!team')

    await act(async () => {
      frame.left()
      await flush()
    })
    expect(result.current).toBeNull()
  })

  it('has no frame room without calls', () => {
    mockApp.current = { calls: { callControls: null } }

    const { result } = renderHook(() => useFrameRoomId())

    expect(result.current).toBeNull()
  })

  it('is in no call and no room without calls', () => {
    mockApp.current = { calls: { callControls: null } }

    const inRoom = renderHook(() => useIsInCall('!team'))
    const room = renderHook(() => useCallRoomId())

    expect(inRoom.result.current).toBe(false)
    expect(room.result.current).toBeNull()
  })

  it('is none without calls (tests, a build without them)', () => {
    mockApp.current = { calls: { callControls: null } }

    const { result } = renderHook(() => useFrameState())

    expect(result.current).toBe('none')
  })
})
