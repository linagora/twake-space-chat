/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { screen } from '@testing-library/react'

import { renderWithTheme } from '@/test/renderWithTheme'

import { staticIdOr } from '../analyticsCapture'
import { CallButton } from './CallEntry'

// react-router 8 is ES modules only, which Jest cannot run as CommonJS: the
// query of the page stands in for it
let mockSearch = new URLSearchParams()
let mockReplaced: boolean | undefined
jest.mock('react-router', () => ({
  useSearchParams: () => [
    mockSearch,
    (
      change: (params: URLSearchParams) => URLSearchParams,
      options?: { replace?: boolean }
    ) => {
      mockSearch = change(new URLSearchParams(mockSearch))
      mockReplaced = options?.replace
    }
  ]
}))
let mockIsInCall = false
jest.mock('./useCall', () => ({
  useFrameState: () => 'none',
  useCall: () => ({ peopleCount: 0, isJoined: mockIsInCall }),
  useIsInCall: () => mockIsInCall,
  joinChoice: () => null,
  describeCallError: () => ''
}))
jest.mock('../chatAppContext', () => ({
  useChatApp: () => ({ app: { calls: { callControls: undefined } } })
}))
jest.mock('../useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key })
}))
jest.mock('@linagora/twake-icons', () => ({ Cross: null, Icon: () => null }))

function renderAsked(isInCall: boolean, mayStart = true): void {
  mockSearch = new URLSearchParams('call=start')
  mockReplaced = undefined
  mockIsInCall = isInCall
  renderWithTheme(
    <QueryClientProvider client={new QueryClient()}>
      <CallButton
        roomId="!space:localhost"
        isDirect={false}
        mayStart={mayStart}
      />
    </QueryClientProvider>
  )
}

describe('CallButton on ?call=start', () => {
  test('opens the screen before the call, never joins, and drops the query', () => {
    renderAsked(false)

    expect(screen.getByTestId('join-call')).toBeTruthy()
    expect(mockSearch.has('call')).toBe(false)
    expect(mockReplaced).toBe(true)
  })

  test('already in the call: only drops the query', () => {
    renderAsked(true)

    expect(screen.queryByTestId('join-call')).toBeNull()
    expect(mockSearch.has('call')).toBe(false)
  })

  test('may not post: no button, and the query does not start a call', () => {
    renderAsked(false, false)

    expect(screen.queryByTestId('start-call')).toBeNull()
    expect(screen.queryByTestId('join-call')).toBeNull()
    expect(mockSearch.has('call')).toBe(false)
  })
})

// Need of 2026-11-09 (every page viewed is tracked): `dialog_left` names a
// dialog after the test id of its root on the body
describe('the screen before the call', () => {
  test('names its dialog on its root', () => {
    renderAsked(false)

    const root = document.body.querySelector(':scope > .MuiDialog-root')
    expect(root).not.toBeNull()
    expect(staticIdOr(root?.getAttribute('data-testid'))).not.toBe('unknown')
  })
})
