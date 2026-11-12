/** @jest-environment jsdom */
import { act, screen } from '@testing-library/react'
import { StrictMode } from 'react'

import { type CallError } from '@/domain/call'
import { renderWithTheme } from '@/test/renderWithTheme'
import { withToasts } from '@/test/withToasts'

import { CallFailedNotice } from './CallFailedNotice'

/*
 * Need of 2026-11-12 (Clément, « Erreurs en toast »): the screen before the
 * call is closed as soon as the frame of Meet starts opening, so an opening
 * that fails has no dialog to say it in. The failure is told by a toast, an
 * error one (it stays until closed), with the message of the cause
 * (`call.error.<code>`, « The call could not be opened… » for the frame
 * itself), exactly one per failure, mounted once for the app.
 */
jest.mock('../useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key, lang: 'en' })
}))
let mockListeners = new Set<(error: CallError) => void>()
let mockHasCalls = true
jest.mock('../chatAppContext', () => ({
  useChatApp: () => ({
    app: {
      calls: {
        callControls: mockHasCalls
          ? {
              subscribeFrameFailures: (
                listener: (error: CallError) => void
              ) => {
                mockListeners.add(listener)
                return () => {
                  mockListeners.delete(listener)
                }
              }
            }
          : null
      }
    },
    accountKey: 'account',
    userId: '@me:localhost'
  })
}))
jest.mock('react-router', () => ({ useLocation: () => ({ pathname: '/' }) }))

const fails = (error: CallError): void => {
  act(() => {
    mockListeners.forEach(listener => {
      listener(error)
    })
  })
}

beforeEach(() => {
  mockListeners = new Set()
  mockHasCalls = true
})

describe('the toast of a call that could not open', () => {
  it('says nothing while nothing failed', () => {
    renderWithTheme(withToasts(<CallFailedNotice />))
    expect(screen.queryByText(/^call\.error\./)).toBe(null)
  })

  it('says « The call could not be opened » when the frame failed', () => {
    renderWithTheme(withToasts(<CallFailedNotice />))
    fails('frame_failed')
    expect(screen.queryByText('call.error.frame_failed')).not.toBe(null)
  })

  it('says the cause when the call server refused', () => {
    renderWithTheme(withToasts(<CallFailedNotice />))
    fails('token_failed')
    expect(screen.queryByText('call.error.token_failed')).not.toBe(null)
    expect(screen.queryByText('call.error.frame_failed')).toBe(null)
  })

  it('is an error toast: it stays until closed, with a Close button', async () => {
    jest.useFakeTimers()
    try {
      renderWithTheme(withToasts(<CallFailedNotice />))
      fails('frame_failed')
      await act(async () => {
        await jest.advanceTimersByTimeAsync(10_000)
      })
      expect(screen.queryByText('call.error.frame_failed')).not.toBe(null)
      expect(screen.queryByRole('button')).not.toBe(null)
    } finally {
      jest.useRealTimers()
    }
  })

  it('shows one toast for one failure, also under StrictMode', () => {
    renderWithTheme(<StrictMode>{withToasts(<CallFailedNotice />)}</StrictMode>)
    fails('frame_failed')
    expect(screen.queryAllByText('call.error.frame_failed')).toHaveLength(1)
  })

  it('does not tell again after it unmounted (no late toast)', () => {
    const view = renderWithTheme(withToasts(<CallFailedNotice />))
    view.unmount()
    renderWithTheme(withToasts(<></>))
    fails('frame_failed')
    expect(screen.queryByText('call.error.frame_failed')).toBe(null)
    expect(mockListeners.size).toBe(0)
  })

  it('says nothing where the app has no calls', () => {
    mockHasCalls = false
    renderWithTheme(withToasts(<CallFailedNotice />))
    expect(screen.queryByText(/^call\.error\./)).toBe(null)
  })
})
