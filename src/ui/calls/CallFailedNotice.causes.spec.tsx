/** @jest-environment jsdom */
import { act, screen } from '@testing-library/react'
import { type ReactElement } from 'react'

import { I18n } from 'twake-i18n'

import { type CallError } from '@/domain/call'
import en from '@/locales/en.json'
import { renderWithTheme } from '@/test/renderWithTheme'
import { withToasts } from '@/test/withToasts'

import { CallFailedNotice } from './CallFailedNotice'

/*
 * Issue #1245 (D703, then D757): when the call server cannot give the call,
 * the toast says which cause it is: it refused (HTTP error), it cannot be
 * reached, it did not answer in time, or the app cannot use its answer. Real
 * English words, not keys. The failures of the frame carry no HTTP status:
 * a refusal is then told without one, never with a hole in the sentence.
 */
const lookup = (dictionary: unknown, key: string): string | undefined => {
  let node: unknown = dictionary
  for (const part of key.split('.')) {
    node = (node as Record<string, unknown> | undefined)?.[part]
  }
  return typeof node === 'string' ? node : undefined
}
const english = (key: string): string | undefined => lookup(en, key)

/** English as the app writes it: the real provider, Polyglot fills `%{…}`. */
const inEnglish = (ui: ReactElement): ReactElement => (
  <I18n
    lang="en"
    defaultLang="en"
    dictRequire={() => en}
    polyglot={null}
    context={null}
  >
    {ui}
  </I18n>
)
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
  it.each(['token_bad_response', 'connection_failed', 'token_timeout'])(
    'says the cause of « %s » in words, not the key',
    code => {
      const words = english(`call.error.${code}`)
      expect(words).toEqual(expect.any(String))
      renderWithTheme(inEnglish(withToasts(<CallFailedNotice />)))
      fails(code)
      expect(screen.queryByText(words ?? '')).not.toBe(null)
    }
  )

  it('says a refusal whose status is unknown without a hole in the sentence', () => {
    renderWithTheme(inEnglish(withToasts(<CallFailedNotice />)))
    fails('token_refused')
    const toast = screen.getByText(/^The call server refused the call\b/)
    expect(toast.textContent).not.toContain('%{')
    expect(toast.textContent).not.toMatch(/\(error\s*\)/)
  })

  it('does not say « refused the call » for an unreachable server', () => {
    renderWithTheme(inEnglish(withToasts(<CallFailedNotice />)))
    fails('connection_failed')
    expect(screen.queryByText(english('call.error.token_failed') ?? '')).toBe(
      null
    )
  })
})
