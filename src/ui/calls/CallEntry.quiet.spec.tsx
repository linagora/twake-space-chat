/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, screen, waitFor } from '@testing-library/react'

import { renderWithTheme } from '@/test/renderWithTheme'

import { CallButton } from './CallEntry'

/*
 * Need of 2026-12-10 (Clément): starting a call must not always interrupt the
 * other person. On the screen before a call that STARTS it, two buttons:
 * « Call » (`call.ring`, a single short line at 390 px; rings, as before: it keeps its test id `join-call`, so that
 * every existing test and e2e of the call stays valid) and « Start without
 * ringing » (`start-call-quiet`, key `call.startQuiet`). Each one calls
 * `join` with its choice: the quiet one gives the choice `withoutRing: true`,
 * the other none. Joining a call that goes on has its single « Join » button
 * (no quiet one: nobody is notified when joining). A voice room never rings
 * (D61): no quiet button.
 */
const mockJoin = jest.fn<Promise<{ ok: true }>, unknown[]>()
let mockCall = { peopleCount: 0, isJoined: false }
let mockIsVoice = false
jest.mock('react-router', () => ({
  useSearchParams: () => [new URLSearchParams(), jest.fn()]
}))
jest.mock('./useCall', () => ({
  useFrameState: () => 'none',
  useCall: () => mockCall,
  useIsInCall: () => false,
  joinChoice: () => ({ withMicrophone: true, withCamera: false }),
  describeCallError: () => ''
}))
jest.mock('../chatAppContext', () => {
  const make = (): unknown => ({
    accountKey: 'a',
    app: {
      rooms: {
        fetchRoomList: () =>
          Promise.resolve([
            {
              room: {
                id: '!team:localhost',
                name: 'Team',
                isVoice: mockIsVoice
              }
            }
          ])
      },
      calls: {
        callControls: {
          join: mockJoin,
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

async function openTheScreen(): Promise<void> {
  renderWithTheme(
    <QueryClientProvider client={new QueryClient()}>
      <CallButton roomId="!team:localhost" isDirect={false} />
    </QueryClientProvider>
  )
  fireEvent.click(screen.getByTestId('start-call'))
  await screen.findByTestId('pre-call-dialog')
}

beforeEach(() => {
  mockJoin.mockReset()
  mockJoin.mockResolvedValue({ ok: true })
  mockCall = { peopleCount: 0, isJoined: false }
  mockIsVoice = false
})

describe('the screen before a call that starts', () => {
  it('offers « Call » and « Without ringing »', async () => {
    await openTheScreen()

    expect(screen.getByTestId('join-call').textContent).toBe('call.ring')
    expect(screen.getByTestId('start-call-quiet').textContent).toBe(
      'call.startQuiet'
    )
  })

  it('« Call » starts the call as before: no choice to skip the ring', async () => {
    await openTheScreen()

    fireEvent.click(screen.getByTestId('join-call'))

    await waitFor(() => {
      expect(mockJoin).toHaveBeenCalledTimes(1)
    })
    expect(mockJoin.mock.calls[0]?.[1]).not.toHaveProperty('withoutRing', true)
  })

  it('« Without ringing » starts the call with the choice not to ring, the switches kept', async () => {
    await openTheScreen()

    fireEvent.click(screen.getByTestId('start-call-quiet'))

    await waitFor(() => {
      expect(mockJoin).toHaveBeenCalledTimes(1)
    })
    expect(mockJoin.mock.calls[0]?.[0]).toBe('!team:localhost')
    expect(mockJoin.mock.calls[0]?.[1]).toEqual(
      expect.objectContaining({
        withoutRing: true,
        withMicrophone: true,
        withCamera: true
      })
    )
  })

  it('cannot be pressed twice while the start is pending', async () => {
    mockJoin.mockReturnValue(new Promise(() => undefined))
    await openTheScreen()

    fireEvent.click(screen.getByTestId('start-call-quiet'))

    await waitFor(() => {
      expect(screen.getByTestId('start-call-quiet')).toHaveProperty(
        'disabled',
        true
      )
    })
    expect(screen.getByTestId('join-call')).toHaveProperty('disabled', true)
  })

  it('has no quiet button for a call that goes on: its single « Join »', async () => {
    mockCall = { peopleCount: 2, isJoined: false }
    await openTheScreen()

    expect(screen.getByTestId('join-call').textContent).toBe('call.join')
    expect(screen.queryByTestId('start-call-quiet')).toBeNull()
  })

  it('has no quiet button in a voice room, which never rings (D61): its button keeps « Start a call »', async () => {
    mockIsVoice = true
    await openTheScreen()

    await waitFor(() => {
      expect(screen.queryByTestId('start-call-quiet')).toBeNull()
      expect(screen.getByTestId('join-call').textContent).toBe('call.start')
    })
  })

  it('« Cancel » closes the screen without starting anything', async () => {
    await openTheScreen()

    fireEvent.click(screen.getByTestId('pre-call-cancel'))

    await waitFor(() => {
      expect(screen.queryByTestId('pre-call-dialog')).toBeNull()
    })
    expect(mockJoin).not.toHaveBeenCalled()
  })
})
