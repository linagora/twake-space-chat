/** @jest-environment jsdom */
import { act, renderHook, waitFor } from '@testing-library/react'

import { useToggleVoiceRoom } from './VoiceRooms'
import { saveDisplayPreferences } from './displayPreferences'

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
