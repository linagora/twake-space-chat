/** @jest-environment jsdom */
import { act, renderHook } from '@testing-library/react'

import { DEFAULT_CALL_CHOICE } from '@/domain/call'

import { useJoinCall } from './useJoinCall'

const mockJoin = jest.fn<Promise<{ ok: true }>, unknown[]>()
let mockHasCalls = true
jest.mock('../chatAppContext', () => ({
  useChatApp: () => ({
    app: {
      calls: {
        get callControls() {
          return mockHasCalls ? { join: mockJoin } : null
        }
      }
    }
  })
}))
jest.mock('../useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key, lang: 'en' })
}))

const FLAG = 'twake-chat.dev.meetIframe'
const CHOICE = { ...DEFAULT_CALL_CHOICE, withCamera: true }

const setPage = (path: string): void => {
  window.history.pushState({}, '', path)
}

const inFrameOf = (): unknown => mockJoin.mock.calls.at(-1)?.[5]

beforeEach(() => {
  localStorage.clear()
  setPage('/rooms/!a')
  mockHasCalls = true
  mockJoin.mockReset()
  mockJoin.mockResolvedValue({ ok: true })
})

afterEach(() => {
  setPage('/')
})

describe('useJoinCall', () => {
  it('switch off: the call is the native one (inFrame is not true)', async () => {
    const { result } = renderHook(() => useJoinCall())

    await result.current('!a', CHOICE, false, 'pointer')

    expect(mockJoin).toHaveBeenCalledTimes(1)
    expect(inFrameOf()).not.toBe(true)
  })

  it('switch on: the call is asked in the frame, the other arguments untouched', async () => {
    localStorage.setItem(FLAG, 'true')
    const { result } = renderHook(() => useJoinCall())

    const answer = await result.current(
      '!a',
      CHOICE,
      true,
      'keyboard',
      'Call at 10:00'
    )

    expect(mockJoin).toHaveBeenCalledWith(
      '!a',
      CHOICE,
      true,
      'keyboard',
      'Call at 10:00',
      true
    )
    expect(answer).toEqual({ ok: true })
  })

  it('switch on, page loaded under /embed/ (Twake Space): never in the frame', async () => {
    localStorage.setItem(FLAG, 'true')
    setPage('/embed/rooms/!a')
    const { result } = renderHook(() => useJoinCall())

    await result.current('!a', CHOICE, false, 'pointer')

    expect(inFrameOf()).not.toBe(true)
  })

  it('only /embed/ is excluded: a room whose name starts like it is not', async () => {
    localStorage.setItem(FLAG, 'true')
    setPage('/rooms/embed')
    const { result } = renderHook(() => useJoinCall())

    await result.current('!a', CHOICE, false, 'pointer')

    expect(inFrameOf()).toBe(true)
  })

  it('follows the switch without a reload', async () => {
    const { result } = renderHook(() => useJoinCall())
    await result.current('!a', CHOICE, false, 'pointer')
    expect(inFrameOf()).not.toBe(true)

    act(() => {
      localStorage.setItem(FLAG, 'true')
      window.dispatchEvent(new StorageEvent('storage', { key: FLAG }))
    })
    await result.current('!a', CHOICE, false, 'pointer')

    expect(inFrameOf()).toBe(true)
  })

  it('without call controls, does nothing and answers nothing', () => {
    mockHasCalls = false
    localStorage.setItem(FLAG, 'true')
    const { result } = renderHook(() => useJoinCall())

    expect(result.current('!a', CHOICE, false, 'pointer')).toBeUndefined()
    expect(mockJoin).not.toHaveBeenCalled()
  })

  it('reads the controls when called, not when rendered', async () => {
    mockHasCalls = false
    const { result } = renderHook(() => useJoinCall())
    mockHasCalls = true

    await result.current('!a', CHOICE, false, 'pointer')

    expect(mockJoin).toHaveBeenCalledTimes(1)
  })
})
