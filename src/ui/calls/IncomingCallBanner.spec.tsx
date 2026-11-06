/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import { type ReactElement } from 'react'

import { renderWithTheme } from '@/test/renderWithTheme'

import { IncomingCallBanner, useIsRinging } from './IncomingCallBanner'
import { answerAsked, askToAnswer, cancelAnswerRequest } from './answerRequest'

const mockJoin = jest.fn<Promise<{ ok: boolean; error?: string }>, unknown[]>()
const mockNavigate = jest.fn()
const mockDecline = jest.fn<Promise<void>, unknown[]>()
let mockRinging: string[] = []
let mockRooms: { room: object }[] = []
let mockDoNotDisturb = false
// The address a crafted link would open: it must answer nothing
let mockSearch = ''

jest.mock('react-router', () => ({
  useLocation: () => ({
    key: 'k',
    pathname: '/rooms/!a',
    search: mockSearch
  }),
  useNavigate: () => mockNavigate,
  useSearchParams: () => [new URLSearchParams(mockSearch), jest.fn()]
}))
jest.mock('../useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key })
}))
jest.mock('../displayPreferences', () => ({
  useDisplayPreferences: () => ({ doNotDisturb: mockDoNotDisturb })
}))
jest.mock('../PersonAvatar', () => ({ PersonAvatar: () => null }))
jest.mock('./useCall', () => ({
  describeCallError: () => 'failed',
  joinChoice: () => ({ withMicrophone: false, withCamera: false }),
  useCallUpdates: () => undefined,
  useFullPage: () => undefined
}))
jest.mock('../chatAppContext', () => ({
  useChatApp: () => ({
    accountKey: 'a',
    userId: '@me:t',
    app: {
      calls: {
        callControls: {
          currentRoomId: () => null,
          fetchIncomingCalls: () => Promise.resolve(mockRinging),
          fetchActiveCalls: () => Promise.resolve(mockRinging),
          fetchRings: () => Promise.resolve([]),
          fetchCall: () =>
            Promise.resolve({ members: [], peopleCount: 1, isJoined: false }),
          join: (...args: unknown[]) => mockJoin(...args),
          decline: (...args: unknown[]) => mockDecline(...args)
        }
      },
      notifications: { tellIncomingCall: () => () => undefined },
      rooms: {
        fetchRoomList: () => Promise.resolve(mockRooms),
        fetchSyncState: () => Promise.resolve('ready'),
        fetchMembers: () => Promise.resolve([])
      }
    }
  })
}))

const ME = '@me:t'

const direct = (id: string): { room: object } => ({
  room: { id, name: id, kind: 'direct', isSpace: false, parentSpaceIds: [] }
})

const show = (client = new QueryClient()): void => {
  renderWithTheme(
    <QueryClientProvider client={client}>
      <IncomingCallBanner />
    </QueryClientProvider>
  )
}

// What the rest of the tab reads (the card of the assistant hides on it)
function RingingProbe(): ReactElement {
  return <p>{useIsRinging() ? 'tab: ringing' : 'tab: quiet'}</p>
}

const showWithTheTab = (): void => {
  renderWithTheme(
    <QueryClientProvider client={new QueryClient()}>
      <IncomingCallBanner />
      <RingingProbe />
    </QueryClientProvider>
  )
}

const ringShown = (): Promise<HTMLElement> => screen.findByTestId('answer-call')

describe('the ring of a call', () => {
  beforeEach(() => {
    localStorage.clear()
    mockRinging = ['!a']
    mockRooms = [direct('!a')]
    mockDoNotDisturb = false
    mockSearch = ''
    mockJoin.mockResolvedValue({ ok: true })
    mockDecline.mockReset()
    mockDecline.mockResolvedValue(undefined)
  })

  afterEach(() => {
    cancelAnswerRequest()
  })

  it('a link with ?call=answer answers nothing: the user still decides', async () => {
    mockSearch = '?call=answer'
    show()

    await ringShown()
    await act(() => Promise.resolve())

    expect(mockJoin).not.toHaveBeenCalled()
  })

  it('Decline tells the room and stops ringing, even if the room cannot be told', async () => {
    mockDecline.mockRejectedValue(new Error('offline'))
    show()

    fireEvent.click(await screen.findByTestId('decline-call'))

    expect(mockDecline).toHaveBeenCalledWith('!a', 'pointer')
    await waitFor(() => {
      expect(screen.queryByTestId('answer-call')).toBeNull()
    })
  })

  it('declined here, the call stops ringing for the rest of this tab at once', async () => {
    // A direct call without a ring event: the calls still say it rings
    showWithTheTab()
    expect(await screen.findByText('tab: ringing')).not.toBeNull()

    fireEvent.click(await screen.findByTestId('decline-call'))

    expect(await screen.findByText('tab: quiet')).not.toBeNull()
  })

  it('declined in another tab, it stops ringing here, banner and tab', async () => {
    showWithTheTab()
    await ringShown()
    expect(await screen.findByText('tab: ringing')).not.toBeNull()

    act(() => {
      localStorage.setItem('twake-chat.declined-calls:@me:t', '["!a"]')
      window.dispatchEvent(
        new StorageEvent('storage', { key: 'twake-chat.declined-calls:@me:t' })
      )
    })

    expect(await screen.findByText('tab: quiet')).not.toBeNull()
    expect(screen.queryByTestId('answer-call')).toBeNull()
  })

  it('without a request, it only rings', async () => {
    show()

    await ringShown()

    expect(mockJoin).not.toHaveBeenCalled()
  })

  it('a click on the notification answers, as a direct call', async () => {
    askToAnswer('!a', ME)
    show()

    await waitFor(() => {
      expect(mockJoin).toHaveBeenCalledTimes(1)
    })
    expect(mockJoin.mock.calls[0]?.[0]).toBe('!a')
    expect(mockJoin.mock.calls[0]?.[2]).toBe(true)
  })

  it('waits for its room: a direct call must end with its caller', async () => {
    mockRooms = []
    askToAnswer('!a', ME)
    show()

    await waitFor(() => {
      expect(screen.queryByTestId('answer-call')).not.toBeNull()
    })

    expect(mockJoin).not.toHaveBeenCalled()
  })

  it('in « Do not disturb », the click of the user still answers', async () => {
    mockDoNotDisturb = true
    askToAnswer('!a', ME)
    show()

    await waitFor(() => {
      expect(mockJoin).toHaveBeenCalledTimes(1)
    })
  })

  it('in « Do not disturb », says when that answer failed', async () => {
    mockDoNotDisturb = true
    mockJoin.mockResolvedValue({ ok: false, error: 'media_failed' })
    askToAnswer('!a', ME)
    show()

    expect(await screen.findByText('failed')).not.toBeNull()
  })

  it('in « Do not disturb », an old failure does not bring the next ring up', async () => {
    mockDoNotDisturb = true
    mockJoin.mockResolvedValue({ ok: false, error: 'media_failed' })
    askToAnswer('!a', ME)
    const client = new QueryClient()
    show(client)
    await screen.findByText('failed')

    mockRinging = []
    await act(() => client.invalidateQueries())
    await waitFor(() => {
      expect(screen.queryByText('failed')).toBeNull()
    })
    mockRinging = ['!a']
    await act(() => client.invalidateQueries())
    await act(() => Promise.resolve())

    expect(screen.queryByTestId('answer-call')).toBeNull()
  })

  it('in « Do not disturb », without a click, stays silent', async () => {
    mockDoNotDisturb = true
    show()

    await act(() => Promise.resolve())

    expect(screen.queryByTestId('answer-call')).toBeNull()
  })

  it('forgets a click whose ring is over: the next call must ring', async () => {
    mockRinging = []
    askToAnswer('!a', ME)
    show()

    await waitFor(() => {
      expect(answerAsked(ME)).toBeNull()
    })
    expect(mockJoin).not.toHaveBeenCalled()
  })

  it('a click of another account does not answer for this one', async () => {
    askToAnswer('!a', '@other:t')
    show()

    await ringShown()
    await act(() => Promise.resolve())

    expect(mockJoin).not.toHaveBeenCalled()
    expect(answerAsked('@other:t')).toBe('!a')
  })

  it('a click answers a room still marked as answered by a tab since closed', async () => {
    localStorage.setItem('twake-chat.declined-calls:@me:t', '["!a"]')
    askToAnswer('!a', ME)
    show()

    await waitFor(() => {
      expect(mockJoin).toHaveBeenCalledTimes(1)
    })
  })

  it('with two rings, answers the one the notification named', async () => {
    mockRinging = ['!a', '!b']
    mockRooms = [direct('!a'), direct('!b')]
    askToAnswer('!b', ME)
    show()

    await waitFor(() => {
      expect(mockJoin).toHaveBeenCalledTimes(1)
    })
    expect(mockJoin.mock.calls[0]?.[0]).toBe('!b')
  })
})
