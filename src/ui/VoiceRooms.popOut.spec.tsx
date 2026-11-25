/** @jest-environment jsdom */
import { act, renderHook, waitFor } from '@testing-library/react'

import { useToggleVoiceRoom } from './VoiceRooms'
import { saveDisplayPreferences } from './displayPreferences'

/*
 * Need of 2026-11-25 (Clément): with « Pop calls out into a window » on
 * (Settings › Personalization, off by default), joining a call opens it in
 * its window of the system (D618/D619). A press on the row of a voice room
 * joins its call (D61): the window is asked for within that press, before
 * anything is awaited (the browser opens it only during a gesture). Leaving
 * by the same row asks for nothing. Never inside Twake Space (D618).
 */
const mockJoin = jest.fn<Promise<{ ok: true }>, unknown[]>()
const mockLeave = jest.fn<Promise<void>, unknown[]>()
jest.mock('react-router', () => ({ useNavigate: () => jest.fn() }))
jest.mock('./calls/useCall', () => ({
  joinChoice: () => ({ withMicrophone: true, withCamera: false }),
  useCallUpdates: () => undefined
}))
jest.mock('./chatAppContext', () => ({
  useChatApp: () => ({
    app: {
      tracking: { trackUiAction: jest.fn() },
      calls: { callControls: { join: mockJoin, leave: mockLeave } }
    }
  })
}))
jest.mock('./useI18n', () => ({ useI18n: () => ({ t: (k: string) => k }) }))

let requestWindow: jest.Mock<Promise<object>, unknown[]>

beforeEach(() => {
  localStorage.clear()
  window.history.pushState({}, '', '/rooms/!other')
  mockJoin.mockReset()
  mockJoin.mockResolvedValue({ ok: true })
  mockLeave.mockReset()
  mockLeave.mockResolvedValue(undefined)
  requestWindow = jest.fn<Promise<object>, unknown[]>(() =>
    Promise.resolve({
      document: document.implementation.createHTMLDocument('call'),
      closed: false,
      close: jest.fn(),
      addEventListener: jest.fn()
    })
  )
  Object.defineProperty(window, 'documentPictureInPicture', {
    configurable: true,
    value: {
      window: null,
      requestWindow: (...args: unknown[]) => requestWindow(...args)
    }
  })
})
afterEach(() => {
  saveDisplayPreferences({ ...({ popOutCalls: false } as object) })
  Reflect.deleteProperty(window, 'documentPictureInPicture')
  window.history.pushState({}, '', '/')
})

const setPopOutCalls = (on: boolean): void => {
  saveDisplayPreferences({ ...({ popOutCalls: on } as object) })
}

describe('the row of a voice room and « Pop calls out into a window »', () => {
  it('switch on: the press that joins asks for the window at once', async () => {
    setPopOutCalls(true)
    const { result } = renderHook(() => useToggleVoiceRoom())

    act(() => {
      result.current.toggle('!v', false)
      // Within the press: nothing awaited yet
      expect(requestWindow).toHaveBeenCalledTimes(1)
    })
    await waitFor(() => {
      expect(mockJoin).toHaveBeenCalledTimes(1)
    })
  })

  it('switch off (the default): no window, the call joins', async () => {
    const { result } = renderHook(() => useToggleVoiceRoom())

    act(() => {
      result.current.toggle('!v', false)
    })

    await waitFor(() => {
      expect(mockJoin).toHaveBeenCalledTimes(1)
    })
    expect(requestWindow).not.toHaveBeenCalled()
  })

  it('switch on, the press that leaves asks for nothing', () => {
    setPopOutCalls(true)
    const { result } = renderHook(() => useToggleVoiceRoom())

    act(() => {
      result.current.toggle('!v', true)
    })

    expect(mockLeave).toHaveBeenCalledWith('pointer')
    expect(requestWindow).not.toHaveBeenCalled()
  })

  it('switch on inside Twake Space (/embed/): no window', async () => {
    setPopOutCalls(true)
    window.history.pushState({}, '', '/embed/rooms/!v')
    const { result } = renderHook(() => useToggleVoiceRoom())

    act(() => {
      result.current.toggle('!v', false)
    })

    await waitFor(() => {
      expect(mockJoin).toHaveBeenCalledTimes(1)
    })
    expect(requestWindow).not.toHaveBeenCalled()
  })
})
