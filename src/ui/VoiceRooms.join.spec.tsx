/** @jest-environment jsdom */
import { act, renderHook } from '@testing-library/react'

import { useToggleVoiceRoom } from './VoiceRooms'

/*
 * Need of 2026-11-11 (Clément, D657, D61): a press on the row of a voice room
 * joins through the one decision of `useJoinCall` like every site; the use
 * case then takes the native path for a voice room (it refuses the frame:
 * `calls.frame.spec.ts`). So here the site asks as the decision says: nothing
 * of its own, the room is never named.
 */
const mockJoin = jest.fn<Promise<{ ok: true }>, unknown[]>()
const mockLeave = jest.fn<Promise<void>, unknown[]>()
const mockNavigate = jest.fn()
jest.mock('react-router', () => ({ useNavigate: () => mockNavigate }))
jest.mock('./calls/useCall', () => ({
  joinChoice: () => ({ withMicrophone: true, withCamera: false }),
  useCallUpdates: () => undefined
}))
// Null: a deployment without calls (D855)
const mockCalls: { callControls: object | null } = {
  callControls: { join: mockJoin, leave: mockLeave }
}
jest.mock('./chatAppContext', () => ({
  useChatApp: () => ({
    app: { tracking: { trackUiAction: jest.fn() }, calls: mockCalls }
  })
}))
jest.mock('./useI18n', () => ({ useI18n: () => ({ t: (k: string) => k }) }))

const FLAG = 'twake-chat.dev.meetIframe'

beforeEach(() => {
  localStorage.clear()
  window.history.pushState({}, '', '/rooms/!v')
  mockJoin.mockReset()
  mockJoin.mockResolvedValue({ ok: true })
  mockLeave.mockReset()
})
afterEach(() => {
  window.history.pushState({}, '', '/')
})

const press = async (): Promise<unknown[]> => {
  const { result } = renderHook(() => useToggleVoiceRoom())
  await act(async () => {
    result.current.toggle('!v', false)
    await Promise.resolve()
  })
  return mockJoin.mock.calls[0] ?? []
}

describe('the row of a voice room', () => {
  it('switch off: joins as today, not in the frame', async () => {
    const args = await press()

    expect(args.slice(0, 4)).toEqual([
      '!v',
      { withMicrophone: true, withCamera: false },
      false,
      'pointer'
    ])
    expect(args[5]).not.toBe(true)
  })

  it('switch on: asks as the decision says (the use case keeps the native path for a voice room)', async () => {
    localStorage.setItem(FLAG, 'true')

    const args = await press()

    expect(args[0]).toBe('!v')
    expect(args[5]).toBe(true)
  })

  it('switch on under /embed/: not in the frame', async () => {
    localStorage.setItem(FLAG, 'true')
    window.history.pushState({}, '', '/embed/rooms/!v')

    const args = await press()

    expect(args[5]).not.toBe(true)
  })

  it('opens the room without calls (D855), as any other row', () => {
    mockCalls.callControls = null
    const { result } = renderHook(() => useToggleVoiceRoom())

    act(() => {
      result.current.toggle('!v', false)
    })

    expect(mockNavigate).toHaveBeenCalledWith('/rooms/!v')
    expect(mockJoin).not.toHaveBeenCalled()
    mockCalls.callControls = { join: mockJoin, leave: mockLeave }
  })

  it('a press on a joined row leaves, whatever the switch', () => {
    localStorage.setItem(FLAG, 'true')
    const { result } = renderHook(() => useToggleVoiceRoom())

    act(() => {
      result.current.toggle('!v', true)
    })

    expect(mockLeave).toHaveBeenCalledWith('pointer')
    expect(mockJoin).not.toHaveBeenCalled()
  })
})
