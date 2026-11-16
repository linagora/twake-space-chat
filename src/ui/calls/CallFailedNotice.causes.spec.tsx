/** @jest-environment jsdom */
import { act, screen } from '@testing-library/react'

import { type CallError } from '@/domain/call'
import en from '@/locales/en.json'
import { renderWithTheme } from '@/test/renderWithTheme'
import { withToasts } from '@/test/withToasts'

import { CallFailedNotice } from './CallFailedNotice'

/*
 * Issue #1245: when the call server cannot give the call, the toast says
 * which cause it is: it refused (HTTP error), it cannot be reached, or its
 * answer was not understood. Real English words, not keys.
 */
const lookup = (dictionary: unknown, key: string): string | undefined => {
  let node: unknown = dictionary
  for (const part of key.split('.')) {
    node = (node as Record<string, unknown> | undefined)?.[part]
  }
  return typeof node === 'string' ? node : undefined
}
const english = (key: string): string | undefined => lookup(en, key)

jest.mock('../useI18n', () => ({
  useI18n: () => ({
    t: (key: string) => {
      let node: unknown = jest.requireActual('@/locales/en.json')
      for (const part of key.split('.')) {
        node = (node as Record<string, unknown> | undefined)?.[part]
      }
      return typeof node === 'string' ? node : key
    },
    lang: 'en'
  })
}))
let mockListeners = new Set<(error: CallError) => void>()
jest.mock('../chatAppContext', () => ({
  useChatApp: () => ({
    app: {
      calls: {
        callControls: {
          subscribeFrameFailures: (listener: (error: CallError) => void) => {
            mockListeners.add(listener)
            return () => {
              mockListeners.delete(listener)
            }
          }
        }
      }
    },
    accountKey: 'account',
    userId: '@me:localhost'
  })
}))
jest.mock('react-router', () => ({ useLocation: () => ({ pathname: '/' }) }))

beforeEach(() => {
  mockListeners = new Set()
})

const fails = (error: string): void => {
  act(() => {
    mockListeners.forEach(listener => {
      listener(error as CallError)
    })
  })
}

describe('the toast of a call server that fails', () => {
  it.each(['token_refused', 'token_bad_response', 'connection_failed'])(
    'says the cause of « %s » in words, not the key',
    code => {
      const words = english(`call.error.${code}`)
      expect(words).toEqual(expect.any(String))
      renderWithTheme(withToasts(<CallFailedNotice />))
      fails(code)
      expect(screen.queryByText(words ?? '')).not.toBe(null)
    }
  )

  it('does not say « refused the call » for an unreachable server', () => {
    renderWithTheme(withToasts(<CallFailedNotice />))
    fails('connection_failed')
    expect(screen.queryByText(english('call.error.token_failed') ?? '')).toBe(
      null
    )
  })
})
