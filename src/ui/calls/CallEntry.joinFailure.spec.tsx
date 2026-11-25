/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, screen } from '@testing-library/react'
import { type ReactElement } from 'react'

import { I18n } from 'twake-i18n'

import en from '@/locales/en.json'
import { renderWithTheme } from '@/test/renderWithTheme'
import { withToasts } from '@/test/withToasts'

import { CallButton } from './CallEntry'

/*
 * Issue #1245 (D757): on the screen before a call (D751: a join error is a
 * toast and the screen stays), a call server that fails says which case it
 * is, a sentence per case and not one for all:
 * - it refused: « The call server refused the call… (error 502) », the HTTP
 *   status in a discreet form;
 * - it cannot be reached: « The call server can't be reached. Check your
 *   connection. »;
 * - it did not answer in time: « The call server did not answer in time. Try
 *   again. »;
 * - its answer is no call server: « The call server gave an answer the app
 *   can't use. ».
 * Nothing changes for a server that offers no calls. Real English words, as
 * the app writes them (Polyglot fills `%{…}`), not keys.
 */
const mockJoin = jest.fn()

jest.mock('react-router', () => ({
  useSearchParams: () => [new URLSearchParams(), jest.fn()]
}))
jest.mock('./useCall', () => ({
  ...jest.requireActual<Record<string, unknown>>('./useCall'),
  useFrameState: () => 'none',
  useCall: () => ({ peopleCount: 0, isJoined: false }),
  useIsInCall: () => false
}))
jest.mock('../chatAppContext', () => {
  // One app for the whole file, as the real one is stable: a new object at
  // each render would look like another app to the screen
  const make = (): unknown => ({
    accountKey: '@alice:localhost',
    app: {
      rooms: {
        fetchRoomList: () =>
          Promise.resolve([
            {
              room: {
                id: '!team:localhost',
                name: 'Team room',
                isEncrypted: false
              }
            }
          ])
      },
      calls: {
        callControls: {
          join: mockJoin,
          switchDevice: () => Promise.resolve(true),
          setBackgroundEffect: () => Promise.resolve(true),
          media: {
            openCameraPreview: () =>
              Promise.resolve({
                attach: () => () => undefined,
                close: () => undefined
              }),
            tiles: () => [],
            supportsBackgroundEffect: () => Promise.resolve(false),
            backgroundEffect: () => 'none',
            fetchDevices: () => Promise.resolve({ devices: [], activeId: null })
          }
        }
      }
    }
  })
  let chat: unknown
  return { useChatApp: () => (chat ??= make()) }
})
jest.mock('@linagora/twake-icons', () => ({ Cross: null, Icon: () => null }))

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

beforeEach(() => {
  // The camera choice a test keeps at Join (2026-11-22) stays in that test
  localStorage.clear()
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: {
      getUserMedia: jest.fn(() => Promise.reject(new Error('not asked'))),
      enumerateDevices: () => Promise.resolve([]),
      addEventListener: jest.fn(),
      removeEventListener: jest.fn()
    }
  })
  window.HTMLMediaElement.prototype.play = jest.fn(() => Promise.resolve())
  window.HTMLMediaElement.prototype.pause = jest.fn()
})

/** Opens the screen before the call and presses « Start a call », which fails. */
async function failToJoin(failure: Record<string, unknown>): Promise<void> {
  mockJoin.mockResolvedValue({ ok: false, ...failure })
  renderWithTheme(
    inEnglish(
      withToasts(
        <QueryClientProvider client={new QueryClient()}>
          <CallButton roomId="!team:localhost" isDirect={false} />
        </QueryClientProvider>
      )
    )
  )
  fireEvent.click(screen.getByTestId('start-call'))
  await screen.findByRole('dialog', { name: 'Team room' })
  fireEvent.click(screen.getByTestId('join-call'))
}

/** The toast, outside the screen before the call, which stays open. */
async function findToast(text: string | RegExp): Promise<HTMLElement> {
  const toast = await screen.findByText(text)
  const dialog = screen.getByTestId('pre-call-dialog')
  expect(dialog.contains(toast)).toBe(false)
  return toast
}

describe('the screen before a call: a call server that fails', () => {
  it.each([502, 403])(
    'a refusal says it refused, with « (error %i) »',
    async status => {
      await failToJoin({ error: 'token_refused', status })

      const toast = await findToast(/^The call server refused the call\b/)
      expect(toast.textContent).toContain(`(error ${String(status)})`)
      expect(toast.textContent).not.toContain('%{')
    }
  )

  it('a server that cannot be reached says to check the connection', async () => {
    await failToJoin({ error: 'connection_failed' })

    await findToast("The call server can't be reached. Check your connection.")
  })

  it('a server that did not answer in time says so, and to try again', async () => {
    await failToJoin({ error: 'token_timeout' })

    await findToast('The call server did not answer in time. Try again.')
  })

  it('an answer that is no call server says the app cannot use it', async () => {
    await failToJoin({ error: 'token_bad_response' })

    await findToast("The call server gave an answer the app can't use.")
  })

  it('no case reads as another: only the refusal says « refused »', async () => {
    await failToJoin({ error: 'token_timeout' })

    await findToast(/did not answer in time/)
    expect(screen.queryByText(/refused the call/)).toBeNull()
  })

  it('a server that offers no calls still says so', async () => {
    await failToJoin({ error: 'no_focus' })

    await findToast('This server offers no calls.')
  })
})
