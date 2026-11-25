/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, screen, waitFor } from '@testing-library/react'

import { renderWithTheme } from '@/test/renderWithTheme'

import { saveDisplayPreferences } from '../displayPreferences'
import { IncomingCallBanner } from './IncomingCallBanner'
import { askToAnswer, cancelAnswerRequest } from './answerRequest'

/*
 * Need of 2026-11-25 (Clément): with « Pop calls out into a window » on
 * (Settings › Personalization, off by default), answering a ring opens the
 * call in its window of the system (D618/D619). The browser opens that
 * window only during a gesture: « Answer » of the ring asks for it within
 * its click, before anything is awaited (the answer first asks the server
 * whether the call still goes on). Never inside Twake Space (D618).
 *
 * The answer from the notification of the system (D578) reaches the page
 * with no gesture in it: the browser refuses the window there, and the call
 * must still be answered, in the page.
 */
const mockJoin = jest.fn<Promise<{ ok: boolean }>, unknown[]>()
const mockControls = {
  currentRoomId: () => null,
  fetchIncomingCalls: () => Promise.resolve(['!a']),
  fetchActiveCalls: () => Promise.resolve(['!a']),
  fetchRings: () => Promise.resolve([]),
  fetchCall: () =>
    Promise.resolve({ members: [], peopleCount: 1, isJoined: false }),
  join: (...args: unknown[]) => mockJoin(...args),
  decline: () => Promise.resolve()
}
const mockApp = {
  calls: { callControls: mockControls },
  notifications: {
    tellIncomingCall: () => () => undefined,
    fetchDoNotDisturb: () => Promise.resolve(false),
    subscribeDoNotDisturb: () => () => undefined
  },
  rooms: {
    fetchRoomList: () =>
      Promise.resolve([
        {
          room: {
            id: '!a',
            name: '!a',
            kind: 'direct',
            isSpace: false,
            parentSpaceIds: []
          }
        }
      ]),
    fetchSyncState: () => Promise.resolve('ready')
  },
  members: { fetchMembers: () => Promise.resolve([]) }
}

jest.mock('react-router', () => ({
  useLocation: () => ({ key: 'k', pathname: '/rooms/!b', search: '' }),
  useNavigate: () => jest.fn(),
  useSearchParams: () => [new URLSearchParams(), jest.fn()]
}))
jest.mock('../useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key })
}))
jest.mock('../PersonAvatar', () => ({ PersonAvatar: () => null }))
jest.mock('./useCall', () => ({
  describeCallError: () => 'failed',
  joinChoice: () => ({ withMicrophone: false, withCamera: false }),
  useCallUpdates: () => undefined,
  useFullPage: () => undefined
}))
jest.mock('../chatAppContext', () => ({
  useChatApp: () => ({ accountKey: 'a', userId: '@me:t', app: mockApp })
}))

let requestWindow: jest.Mock<Promise<object>, unknown[]>

function installPictureInPicture(refuse = false): void {
  requestWindow = jest.fn<Promise<object>, unknown[]>(() =>
    refuse
      ? Promise.reject(new DOMException('no gesture', 'NotAllowedError'))
      : Promise.resolve({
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
}

const setPopOutCalls = (on: boolean): void => {
  saveDisplayPreferences({ ...({ popOutCalls: on } as object) })
}

const show = (props: Parameters<typeof IncomingCallBanner>[0] = {}): void => {
  renderWithTheme(
    <QueryClientProvider client={new QueryClient()}>
      <IncomingCallBanner {...props} />
    </QueryClientProvider>
  )
}

const answerButton = (): Promise<HTMLElement> =>
  screen.findByRole('button', { name: 'call.answer' })

beforeEach(() => {
  localStorage.clear()
  mockJoin.mockReset()
  mockJoin.mockResolvedValue({ ok: true })
  installPictureInPicture()
})

afterEach(() => {
  setPopOutCalls(false)
  cancelAnswerRequest()
  window.history.pushState({}, '', '/')
  Reflect.deleteProperty(window, 'documentPictureInPicture')
})

describe('answering a ring with « Pop calls out into a window » on', () => {
  it('asks for the window within the click of « Answer », before anything is awaited', async () => {
    setPopOutCalls(true)
    show()

    fireEvent.click(await answerButton())

    expect(requestWindow).toHaveBeenCalledTimes(1)
    await waitFor(() => {
      expect(mockJoin).toHaveBeenCalledTimes(1)
    })
  })

  it('answered from the notification of the system, no gesture in the page: the call is still answered', async () => {
    setPopOutCalls(true)
    installPictureInPicture(true)
    askToAnswer('!a', '@me:t')
    show()

    await waitFor(() => {
      expect(mockJoin).toHaveBeenCalledTimes(1)
    })
    expect(mockJoin.mock.calls[0]?.[0]).toBe('!a')
  })
})

describe('answering a ring without the window', () => {
  it('switch off (the default): « Answer » asks for no window', async () => {
    show()

    fireEvent.click(await answerButton())

    await waitFor(() => {
      expect(mockJoin).toHaveBeenCalledTimes(1)
    })
    expect(requestWindow).not.toHaveBeenCalled()
  })

  it('inside Twake Space, even with the switch on', async () => {
    setPopOutCalls(true)
    window.history.pushState({}, '', '/embed/rooms/!b')
    show({ isEmbedded: true })

    fireEvent.click(await answerButton())

    await waitFor(() => {
      expect(mockJoin).toHaveBeenCalledTimes(1)
    })
    expect(requestWindow).not.toHaveBeenCalled()
  })
})
