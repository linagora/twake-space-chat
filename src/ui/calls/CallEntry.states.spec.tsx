/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, screen } from '@testing-library/react'
import { type ReactElement } from 'react'

import { renderWithTheme } from '@/test/renderWithTheme'

import { CallButton, OngoingCallBanner } from './CallEntry'

/*
 * What the user sees of the call entry in each state of the room: nobody in
 * the call (« Start a call »), people in it (« Join the call »), already in
 * it (nothing), no right to post, and the banner of a call going on without
 * the user. The screen before the call exists only after a press.
 */
let mockSearch = new URLSearchParams()
jest.mock('react-router', () => ({
  useSearchParams: () => [
    mockSearch,
    (change: (params: URLSearchParams) => URLSearchParams) => {
      mockSearch = change(new URLSearchParams(mockSearch))
    }
  ]
}))
let mockCall: { peopleCount: number; isJoined: boolean } | null = null
let mockIsInCall = false
jest.mock('./useCall', () => ({
  useFrameState: () => 'none',
  useCall: () => mockCall,
  useIsInCall: () => mockIsInCall,
  joinChoice: () => null,
  describeCallError: () => ''
}))
jest.mock('../chatAppContext', () => {
  // One app for the whole file, as the real one is stable: a new object at
  // each render would look like another app to the screen
  const make = (): unknown => ({
    accountKey: 'a',
    app: {
      rooms: { fetchRoomList: () => Promise.resolve([]) },
      calls: {
        callControls: {
          media: {
            openCameraPreview: () =>
              Promise.resolve({
                attach: () => () => undefined,
                close: () => undefined
              }),
            fetchDevices: () =>
              Promise.resolve({ devices: [], activeId: null }),
            supportsBackgroundEffect: () => Promise.resolve(false)
          }
        }
      }
    }
  })
  let chat: unknown
  return { useChatApp: () => (chat ??= make()) }
})
jest.mock('../useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key, lang: 'en' })
}))
jest.mock('@linagora/twake-icons', () => ({ Cross: null, Icon: () => null }))

function show(ui: ReactElement): void {
  renderWithTheme(
    <QueryClientProvider client={new QueryClient()}>{ui}</QueryClientProvider>
  )
}

function button(
  isDirect = false,
  mayStart = true,
  isButtonHidden = false
): ReactElement {
  return (
    <CallButton
      roomId="!team:localhost"
      isDirect={isDirect}
      mayStart={mayStart}
      isButtonHidden={isButtonHidden}
    />
  )
}

beforeEach(() => {
  // The camera choice a test keeps at Join (2026-11-22) stays in that test
  localStorage.clear()
  mockSearch = new URLSearchParams()
  mockCall = { peopleCount: 0, isJoined: false }
  mockIsInCall = false
})

describe('the call button', () => {
  it('shows nothing while the call state is unknown', () => {
    mockCall = null
    show(button())

    expect(screen.queryByTestId('start-call')).toBeNull()
  })

  it('nobody in the call: offers to start it, and no screen is open before the press', () => {
    show(button())

    expect(screen.getByRole('button', { name: 'call.start' })).not.toBeNull()
    expect(screen.queryByTestId('pre-call-dialog')).toBeNull()
  })

  it('nobody in the call: the press opens the screen with « Start a call »', async () => {
    show(button())
    fireEvent.click(screen.getByTestId('start-call'))

    const dialog = await screen.findByTestId('pre-call-dialog')
    expect(dialog.textContent).not.toContain('call.prepare')
    expect(screen.getByTestId('join-call').textContent).toBe('call.start')
  })

  it.each([1, 2])(
    '%i in the call: offers to join, and the screen says « Join the call »',
    async count => {
      mockCall = { peopleCount: count, isJoined: false }
      show(button())

      expect(screen.getByRole('button', { name: 'call.join' })).not.toBeNull()
      fireEvent.click(screen.getByTestId('start-call'))
      const dialog = await screen.findByTestId('pre-call-dialog')
      expect(dialog.textContent).not.toContain('call.prepare')
      expect(screen.getByTestId('join-call').textContent).toBe('call.join')
    }
  )

  it('already in the call: no button', () => {
    mockCall = { peopleCount: 1, isJoined: true }
    show(button())

    expect(screen.queryByTestId('start-call')).toBeNull()
  })

  it('may not post, nobody in the call: no button', () => {
    show(button(false, false))

    expect(screen.queryByTestId('start-call')).toBeNull()
  })

  it('may not post, one person in the call: can still join', () => {
    mockCall = { peopleCount: 1, isJoined: false }
    show(button(false, false))

    expect(screen.getByRole('button', { name: 'call.join' })).not.toBeNull()
  })

  it('button hidden: draws nothing until the screen is asked for', () => {
    show(button(false, true, true))

    expect(screen.queryByTestId('start-call')).toBeNull()
    expect(screen.queryByTestId('pre-call-dialog')).toBeNull()
  })

  it('button hidden, ?call=start: the screen opens without a button', () => {
    mockSearch = new URLSearchParams('call=start')
    show(button(false, true, true))

    expect(screen.getByTestId('pre-call-dialog')).not.toBeNull()
    expect(screen.queryByTestId('start-call')).toBeNull()
  })

  it('?call=start with a call state unknown: no screen, the query is dropped', () => {
    mockCall = null
    mockSearch = new URLSearchParams('call=start')
    show(button())

    expect(screen.queryByTestId('pre-call-dialog')).toBeNull()
    expect(mockSearch.has('call')).toBe(false)
  })

  it('?call=start while in another call of the account: no screen', () => {
    mockIsInCall = true
    mockSearch = new URLSearchParams('call=start')
    show(button())

    expect(screen.queryByTestId('pre-call-dialog')).toBeNull()
    expect(mockSearch.has('call')).toBe(false)
  })

  it('?call=start, call joined but not flagged in call: no screen', () => {
    mockCall = { peopleCount: 1, isJoined: true }
    mockSearch = new URLSearchParams('call=start')
    show(button())

    expect(screen.queryByTestId('pre-call-dialog')).toBeNull()
  })

  it('?call=start with people in the call: the screen says « Join the call »', () => {
    mockCall = { peopleCount: 1, isJoined: false }
    mockSearch = new URLSearchParams('call=start')
    show(button(false, false))

    expect(screen.getByTestId('join-call').textContent).toBe('call.join')
  })
})

describe('the banner of a call going on without the user', () => {
  it.each([
    ['the state is unknown', null],
    ['nobody is in it', { peopleCount: 0, isJoined: false }],
    ['the user is in it', { peopleCount: 2, isJoined: true }]
  ])('shows nothing when %s', (_name, call) => {
    mockCall = call
    show(<OngoingCallBanner roomId="!team:localhost" isDirect={false} />)

    expect(screen.queryByTestId('ongoing-call')).toBeNull()
  })

  it('shows who is in it; « Join the call » opens the screen only on the press', async () => {
    mockCall = { peopleCount: 1, isJoined: false }
    show(<OngoingCallBanner roomId="!team:localhost" isDirect={false} />)

    expect(screen.getByTestId('ongoing-call').textContent).toContain(
      'call.ongoing'
    )
    expect(screen.queryByTestId('pre-call-dialog')).toBeNull()

    fireEvent.click(screen.getByTestId('ongoing-call-join'))

    await screen.findByTestId('pre-call-dialog')
    expect(screen.getByTestId('join-call').textContent).toBe('call.join')
  })
})
