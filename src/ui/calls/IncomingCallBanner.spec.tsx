/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import { type ReactElement } from 'react'

import { renderWithTheme } from '@/test/renderWithTheme'

import { saveDisplayPreferences } from '../displayPreferences'
import { chatKeys } from '../queries'
import { IncomingCallBanner, useIsRinging } from './IncomingCallBanner'
import { answerAsked, askToAnswer, cancelAnswerRequest } from './answerRequest'

const mockJoin = jest.fn<Promise<{ ok: boolean; error?: string }>, unknown[]>()
const mockNavigate = jest.fn()
const mockDecline = jest.fn<Promise<void>, unknown[]>()
const mockFetchCall = jest.fn<Promise<object>, unknown[]>()
const mockTell = jest.fn<() => void, unknown[]>()
const mockStopRing = jest.fn()
const mockFullPage = jest.fn()
let mockRinging: string[] = []
// The calls going on; null: the same as the ringing ones
let mockActive: string[] | null = null
let mockRings: object[] = []
let mockRooms: { room: object }[] = []
let mockMembers: object[] = []
let mockSyncState = 'ready'
// The room of the call the user is in
let mockCurrentRoom: string | null = null
let mockHasCalls = true
// « Do not disturb »: the master push rule of the account (Clément,
// 2026-11-10), read and followed through the app, never kept on the device
let mockDoNotDisturb = false
const mockDoNotDisturbListeners = new Set<(isOn: boolean) => void>()
// The notification schedule of the account (Clément, 2026-11-20), account
// data; null: none. Outside its hours a call rings as in « Do not disturb »
let mockSchedule: object | null = null
// The address a crafted link would open: it must answer nothing
let mockSearch = ''
// How many times the rooms that ring were asked for
let mockReads = 0

const mockControls = {
  currentRoomId: () => mockCurrentRoom,
  fetchIncomingCalls: () => {
    mockReads += 1
    return Promise.resolve(mockRinging)
  },
  fetchActiveCalls: () => Promise.resolve(mockActive ?? mockRinging),
  fetchRings: () => Promise.resolve(mockRings),
  fetchCall: (...args: unknown[]) => mockFetchCall(...args),
  join: (...args: unknown[]) => mockJoin(...args),
  decline: (...args: unknown[]) => mockDecline(...args)
}
const mockApp = {
  calls: {
    get callControls() {
      return mockHasCalls ? mockControls : null
    }
  },
  notifications: {
    tellIncomingCall: (...args: unknown[]) => mockTell(...args),
    fetchDoNotDisturb: () => Promise.resolve(mockDoNotDisturb),
    fetchNotificationSchedule: () => Promise.resolve(mockSchedule),
    subscribeDoNotDisturb: (listener: (isOn: boolean) => void) => {
      mockDoNotDisturbListeners.add(listener)
      return () => {
        mockDoNotDisturbListeners.delete(listener)
      }
    }
  },
  rooms: {
    fetchRoomList: () => Promise.resolve(mockRooms),
    fetchSyncState: () => Promise.resolve(mockSyncState)
  },
  members: { fetchMembers: () => Promise.resolve(mockMembers) }
}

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
jest.mock('../PersonAvatar', () => ({ PersonAvatar: () => null }))
jest.mock('./useCall', () => ({
  describeCallError: () => 'failed',
  joinChoice: () => ({ withMicrophone: false, withCamera: false }),
  useCallUpdates: () => undefined,
  useFullPage: (isFull: boolean) => {
    mockFullPage(isFull)
  }
}))
jest.mock('../chatAppContext', () => ({
  useChatApp: () => ({ accountKey: 'a', userId: '@me:t', app: mockApp })
}))

const ME = '@me:t'
const DECLINED = 'twake-chat.declined-calls:@me:t'

const direct = (id: string): { room: object } => ({
  room: { id, name: id, kind: 'direct', isSpace: false, parentSpaceIds: [] }
})

// « General » of a space, where Pierre calls
const GROUP = {
  room: {
    id: '!g',
    name: 'General',
    kind: 'discussion',
    isSpace: false,
    parentSpaceIds: ['!s']
  }
}
const PIERRE = '@pierre:t'

const callOf = (
  people: string[],
  peopleCount = people.length || 1
): Promise<object> =>
  Promise.resolve({
    members: people.map(userId => ({ userId })),
    peopleCount,
    isJoined: false
  })

const show = (
  client = new QueryClient(),
  props: Parameters<typeof IncomingCallBanner>[0] = {}
): void => {
  renderWithTheme(
    <QueryClientProvider client={client}>
      <IncomingCallBanner {...props} />
    </QueryClientProvider>
  )
}

const settle = async (): Promise<void> => {
  // React Query tells its observers on a timer: wait for timers, not promises
  for (let turn = 0; turn < 5; turn += 1) {
    await act(
      () =>
        new Promise(resolve => {
          setTimeout(resolve, 0)
        })
    )
  }
}

const storedDeclined = (): unknown =>
  JSON.parse(localStorage.getItem(DECLINED) ?? '[]')

const tolds = (): Record<string, unknown>[] =>
  mockTell.mock.calls.map(([told]) => told as Record<string, unknown>)

const answerButton = (): Promise<HTMLElement> =>
  screen.findByRole('button', { name: 'call.answer' })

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

// Under fake timers: lets the clock run, and React Query tell its observers
const advance = (ms: number): Promise<void> =>
  act(async () => {
    await jest.advanceTimersByTimeAsync(ms)
  })

describe('the ring of a call', () => {
  beforeEach(() => {
    localStorage.clear()
    mockRinging = ['!a']
    mockActive = null
    mockRings = []
    mockRooms = [direct('!a')]
    mockMembers = []
    mockSyncState = 'ready'
    mockCurrentRoom = null
    mockHasCalls = true
    mockDoNotDisturb = false
    mockSearch = ''
    mockReads = 0
    mockJoin.mockResolvedValue({ ok: true })
    mockDecline.mockReset()
    mockDecline.mockResolvedValue(undefined)
    mockFetchCall.mockImplementation(() => callOf([]))
    mockTell.mockImplementation(() => mockStopRing)
  })

  afterEach(() => {
    mockDoNotDisturbListeners.clear()
    // The version of D650 kept the choice on the device: back to off
    saveDisplayPreferences({ ...({ doNotDisturb: false } as object) })
    cancelAnswerRequest()
    jest.restoreAllMocks()
    jest.useRealTimers()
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

  it('rings although an earlier version kept « Do not disturb » on the device, the master rule off', async () => {
    saveDisplayPreferences({ ...({ doNotDisturb: true } as object) })
    show()

    expect(await ringShown()).not.toBeNull()
  })

  it('goes silent when another device turns « Do not disturb » on while it rings', async () => {
    show()
    await ringShown()
    await waitFor(() => {
      expect(mockTell).toHaveBeenCalled()
    })

    act(() => {
      mockDoNotDisturb = true
      mockDoNotDisturbListeners.forEach(listener => {
        listener(true)
      })
    })

    await waitFor(() => {
      expect(screen.queryByTestId('answer-call')).toBeNull()
    })
    expect(mockStopRing).toHaveBeenCalled()
  })

  // D652: if the rule cannot be read, the app rings
  it('rings when « Do not disturb » cannot be read', async () => {
    const read = jest
      .spyOn(mockApp.notifications, 'fetchDoNotDisturb')
      .mockRejectedValue(new Error('offline'))
    // As the app builds it (main.tsx): a failed read is not tried again
    show(new QueryClient({ defaultOptions: { queries: { retry: false } } }))

    expect(await ringShown()).not.toBeNull()
    expect(read).toHaveBeenCalled()
  })

  it('in « Do not disturb », without a click, stays silent', async () => {
    mockDoNotDisturb = true
    show()

    await settle()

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

  it('a direct call shows who calls, and rings until answered', async () => {
    show()

    expect(
      await screen.findByRole('dialog', {
        name: '!a',
        description: 'call.isCalling'
      })
    ).not.toBeNull()
    expect(screen.getByRole('button', { name: 'call.decline' })).not.toBeNull()
  })

  it('without call controls, nothing rings', async () => {
    mockHasCalls = false
    showWithTheTab()

    await settle()

    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByText('tab: quiet')).not.toBeNull()
  })

  it('the rest of the tab knows a call rings, without the banner', async () => {
    renderWithTheme(
      <QueryClientProvider client={new QueryClient()}>
        <RingingProbe />
      </QueryClientProvider>
    )

    expect(await screen.findByText('tab: ringing')).not.toBeNull()
  })

  it('in « Do not disturb », the rest of the tab hears no ring', async () => {
    mockDoNotDisturb = true
    renderWithTheme(
      <QueryClientProvider client={new QueryClient()}>
        <RingingProbe />
      </QueryClientProvider>
    )

    await settle()

    expect(screen.getByText('tab: quiet')).not.toBeNull()
  })

  it('the call the user is in rings no more', async () => {
    mockCurrentRoom = '!a'
    showWithTheTab()

    await settle()

    expect(screen.queryByTestId('incoming-call')).toBeNull()
    expect(screen.getByText('tab: quiet')).not.toBeNull()
  })

  it('a call ringing during another call is a banner above it, which answers', async () => {
    mockCurrentRoom = '!x'
    mockRinging = ['!x', '!a']
    show()

    const banner = await screen.findByRole('alert')

    expect(banner.textContent).toContain('call.incoming')
    expect(screen.queryByRole('dialog')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'call.answer' }))
    await waitFor(() => {
      expect(mockJoin).toHaveBeenCalledTimes(1)
    })
    expect(mockJoin.mock.calls[0]?.[0]).toBe('!a')
  })

  it('a group call during another call says who calls, and where', async () => {
    mockCurrentRoom = '!x'
    mockRinging = ['!g']
    mockRooms = [GROUP]
    mockMembers = [{ userId: PIERRE, name: 'Pierre', avatarUrl: null }]
    mockFetchCall.mockImplementation(() => callOf([ME, PIERRE]))
    show()

    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toContain('call.incomingIn')
    })
  })

  it('a group call shows who calls in it, not the room', async () => {
    mockRinging = ['!g']
    mockRooms = [GROUP]
    mockMembers = [{ userId: PIERRE, name: 'Pierre', avatarUrl: null }]
    mockFetchCall.mockImplementation(() => callOf([ME, PIERRE]))
    show()

    expect(
      await screen.findByRole('dialog', {
        name: 'Pierre',
        description: 'call.isCallingIn'
      })
    ).not.toBeNull()
  })

  it('a group call whose caller has no profile yet shows their id', async () => {
    mockRinging = ['!g']
    mockRooms = [GROUP]
    mockFetchCall.mockImplementation(() => callOf([ME, PIERRE]))
    show()

    expect(
      await screen.findByRole('dialog', {
        name: PIERRE,
        description: 'call.isCallingIn'
      })
    ).not.toBeNull()
  })

  it('a group call with nobody else in it yet shows the room', async () => {
    mockRinging = ['!g']
    mockRooms = [GROUP]
    show()

    expect(
      await screen.findByRole('dialog', {
        name: 'General',
        description: 'call.isCalling'
      })
    ).not.toBeNull()
  })

  it('a group call answered from the banner joins as a group', async () => {
    mockRinging = ['!g']
    mockRooms = [GROUP]
    mockFetchCall.mockImplementation(() => callOf([ME, PIERRE]))
    show()

    fireEvent.click(await answerButton())

    await waitFor(() => {
      expect(mockJoin).toHaveBeenCalledTimes(1)
    })
    expect(mockJoin.mock.calls[0]?.[0]).toBe('!g')
    expect(mockJoin.mock.calls[0]?.[2]).toBe(false)
    expect(mockJoin.mock.calls[0]?.[3]).toBe('pointer')
  })

  it('the system is told of a direct ring, with its ring event', async () => {
    mockRings = [{ roomId: '!a', eventId: '$ring', until: 123 }]
    show()

    await waitFor(() => {
      expect(tolds()).toContainEqual(
        expect.objectContaining({
          roomId: '!a',
          title: '!a',
          body: 'call.isCalling',
          answerLabel: 'call.joinTitle',
          declineLabel: 'call.decline',
          ring: { eventId: '$ring', until: 123 },
          isInCall: false
        })
      )
    })
    expect(tolds().every(told => told.spaceId === undefined)).toBe(true)
  })

  it('the system is told of a group ring with its caller and its space', async () => {
    mockRinging = ['!g']
    mockRooms = [GROUP]
    mockMembers = [{ userId: PIERRE, name: 'Pierre', avatarUrl: null }]
    mockFetchCall.mockImplementation(() => callOf([ME, PIERRE]))
    show()

    await waitFor(() => {
      expect(tolds()).toContainEqual(
        expect.objectContaining({
          roomId: '!g',
          spaceId: '!s',
          title: 'Pierre',
          body: 'call.isCallingIn'
        })
      )
    })
  })

  it('a group ring waits for its caller before telling the system', async () => {
    mockRinging = ['!g']
    mockRooms = [GROUP]
    mockFetchCall.mockImplementation(() => new Promise(() => undefined))
    show()

    await screen.findByRole('dialog')
    await settle()

    expect(mockTell).not.toHaveBeenCalled()
  })

  it('a ring of a room not listed yet is told under the name of the app', async () => {
    mockRooms = []
    show()

    await waitFor(() => {
      expect(tolds()).toContainEqual(
        expect.objectContaining({ roomId: '!a', title: 'app.title' })
      )
    })
  })

  it('the system is told a ring comes during a call', async () => {
    mockCurrentRoom = '!x'
    mockRinging = ['!x', '!a']
    show()

    await waitFor(() => {
      expect(tolds()).toContainEqual(
        expect.objectContaining({ roomId: '!a', isInCall: true })
      )
    })
  })

  it('in « Do not disturb », the system is not told', async () => {
    mockDoNotDisturb = true
    show()

    await settle()

    expect(mockTell).not.toHaveBeenCalled()
  })

  it('answered, the ring of the system stops at once and the call connects', async () => {
    mockJoin.mockImplementation(() => new Promise(() => undefined))
    show()
    await waitFor(() => {
      expect(mockTell).toHaveBeenCalled()
    })

    fireEvent.click(await answerButton())

    expect(mockStopRing).toHaveBeenCalled()
    expect(
      await screen.findByRole('dialog', { description: 'call.connecting' })
    ).not.toBeNull()
    expect(mockNavigate).toHaveBeenCalledWith('/rooms/!a')
  })

  it('answered, the other tabs and frames go quiet', async () => {
    mockJoin.mockImplementation(() => new Promise(() => undefined))
    show()

    fireEvent.click(await answerButton())

    expect(storedDeclined()).toEqual(['!a'])
  })

  it('answered and joined, the ring is gone', async () => {
    show()

    fireEvent.click(await answerButton())

    await waitFor(() => {
      expect(mockJoin).toHaveBeenCalledTimes(1)
    })
    expect(mockJoin.mock.calls[0]?.[2]).toBe(true)
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull()
    })
  })

  it('a call that ended before the click is not started again', async () => {
    mockFetchCall.mockImplementation(() => callOf([], 0))
    show()

    fireEvent.click(await answerButton())
    await settle()

    expect(mockFetchCall).toHaveBeenCalledWith('!a')
    expect(mockJoin).not.toHaveBeenCalled()
  })

  it('a join that fails says so, and the other tabs ring again', async () => {
    mockJoin.mockResolvedValue({ ok: false, error: 'media_failed' })
    showWithTheTab()

    fireEvent.click(await answerButton())

    expect(
      await screen.findByRole('dialog', { description: 'failed' })
    ).not.toBeNull()
    expect(storedDeclined()).toEqual([])
    expect(await screen.findByText('tab: ringing')).not.toBeNull()
  })

  it('inside Twake Space, answering stays on the room shown', async () => {
    show(new QueryClient(), { isEmbedded: true })

    fireEvent.click(await answerButton())

    await waitFor(() => {
      expect(mockJoin).toHaveBeenCalledTimes(1)
    })
    expect(mockNavigate).not.toHaveBeenCalled()
  })

  it('inside Twake Space, a ring asks for the page of Space', async () => {
    show(new QueryClient(), { isEmbedded: true })

    await ringShown()

    await waitFor(() => {
      expect(mockFullPage).toHaveBeenLastCalledWith(true)
    })
  })

  it('outside Twake Space, a ring asks for no page', async () => {
    show()

    await ringShown()

    expect(mockFullPage).not.toHaveBeenCalledWith(true)
  })

  it('in « Do not disturb », the call being answered shows it connects', async () => {
    mockDoNotDisturb = true
    mockJoin.mockImplementation(() => new Promise(() => undefined))
    askToAnswer('!a', ME)
    show()

    expect(
      await screen.findByRole('dialog', { description: 'call.connecting' })
    ).not.toBeNull()
  })

  it('for an account not on screen, answering puts it on screen at the room', async () => {
    const onAnswer = jest.fn()
    show(new QueryClient(), { onAnswer })

    fireEvent.click(await answerButton())

    expect(onAnswer).toHaveBeenCalledWith('!a')
    expect(answerAsked(ME)).toBe('!a')
    await settle()
    expect(mockJoin).not.toHaveBeenCalled()
  })

  it('for an account not on screen, a click on the notification waits for it', async () => {
    askToAnswer('!a', ME)
    show(new QueryClient(), { onAnswer: jest.fn() })

    await ringShown()
    await settle()

    expect(mockJoin).not.toHaveBeenCalled()
    expect(answerAsked(ME)).toBe('!a')
  })

  it('for an account not on screen, a click is kept while its ring is not known', async () => {
    mockRinging = []
    askToAnswer('!a', ME)
    show(new QueryClient(), { onAnswer: jest.fn() })

    await settle()

    expect(answerAsked(ME)).toBe('!a')
  })

  it('the ring the notification named shows first', async () => {
    mockRinging = ['!a', '!b']
    mockRooms = [direct('!a'), direct('!b')]
    askToAnswer('!b', ME)
    show(new QueryClient(), { onAnswer: jest.fn() })

    expect(await screen.findByRole('dialog', { name: '!b' })).not.toBeNull()
  })

  it('before the first sync, a declined call is not forgotten', async () => {
    localStorage.setItem(DECLINED, '["!a"]')
    mockSyncState = 'syncing'
    mockRinging = []
    const client = new QueryClient()
    show(client)
    await settle()

    mockRinging = ['!a']
    await act(() => client.invalidateQueries())
    await settle()

    expect(storedDeclined()).toEqual(['!a'])
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('once synced, a declined call that ended is forgotten: the next one rings', async () => {
    localStorage.setItem(DECLINED, '["!a"]')
    mockRinging = []
    const client = new QueryClient()
    show(client)
    await waitFor(() => {
      expect(storedDeclined()).toEqual([])
    })

    mockRinging = ['!a']
    await act(() => client.invalidateQueries())

    expect(await screen.findByRole('dialog', { name: '!a' })).not.toBeNull()
  })

  it('a declined call still going on stays quiet, the next one rings', async () => {
    localStorage.setItem(DECLINED, '["!a"]')
    mockRinging = ['!a', '!b']
    mockRooms = [direct('!a'), direct('!b')]
    show()

    expect(await screen.findByRole('dialog', { name: '!b' })).not.toBeNull()
    await settle()
    expect(storedDeclined()).toEqual(['!a'])
  })

  it('a decline the storage refused still holds in this page', async () => {
    showWithTheTab()
    await ringShown()
    jest.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked')
    })

    fireEvent.click(screen.getByRole('button', { name: 'call.decline' }))
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: DECLINED }))
    })

    expect(await screen.findByText('tab: quiet')).not.toBeNull()
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('a ring that ends with no news is read again until it is gone', async () => {
    jest.useFakeTimers()
    show()
    await ringShown()

    mockRinging = []
    await act(async () => {
      await jest.advanceTimersByTimeAsync(5000)
    })

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull()
    })
  })

  it('a ring that ends with no news is gone 5 s later', async () => {
    jest.useFakeTimers()
    show()
    await ringShown()

    mockRinging = []
    await advance(5000)

    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('while nothing rings, the calls are not read again on their own', async () => {
    jest.useFakeTimers()
    mockRinging = []
    show()
    await advance(100)
    const reads = mockReads

    await advance(30_000)

    expect(reads).toBeGreaterThan(0)
    expect(mockReads).toBe(reads)
  })

  it('the rest of the tab does not read a ringing call again on its own', async () => {
    jest.useFakeTimers()
    renderWithTheme(
      <QueryClientProvider client={new QueryClient()}>
        <RingingProbe />
      </QueryClientProvider>
    )
    expect(await screen.findByText('tab: ringing')).not.toBeNull()
    const reads = mockReads

    await advance(30_000)

    expect(mockReads).toBe(reads)
  })

  it('once the first sync is over, the calls are read again: a ring met during it shows', async () => {
    mockSyncState = 'syncing'
    mockRinging = []
    const client = new QueryClient()
    show(client)
    await settle()
    expect(screen.queryByRole('dialog')).toBeNull()

    mockRinging = ['!a']
    mockSyncState = 'ready'
    await act(() => client.invalidateQueries({ queryKey: chatKeys.sync('a') }))

    expect(await screen.findByRole('dialog', { name: '!a' })).not.toBeNull()
  })

  it('the failure of an answer says nothing of the next ring', async () => {
    mockJoin.mockResolvedValue({ ok: false, error: 'media_failed' })
    const client = new QueryClient()
    show(client)
    fireEvent.click(await answerButton())
    await screen.findByRole('dialog', { description: 'failed' })
    mockRinging = []
    await act(() => client.invalidateQueries())
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull()
    })

    mockRinging = ['!a']
    await act(() => client.invalidateQueries())

    expect(
      await screen.findByRole('dialog', { description: 'call.isCalling' })
    ).not.toBeNull()
  })

  it('a ring of a room not listed yet still answers from its button', async () => {
    mockRooms = []
    show()

    fireEvent.click(await answerButton())

    await waitFor(() => {
      expect(mockJoin).toHaveBeenCalledTimes(1)
    })
    expect(mockJoin.mock.calls[0]?.[0]).toBe('!a')
  })

  it('a direct ring reads no call before it is answered', async () => {
    show()

    await ringShown()
    await settle()

    expect(mockFetchCall).not.toHaveBeenCalled()
  })

  it('a group call where the user is alone shows the room once the call is read', async () => {
    mockRinging = ['!g']
    mockRooms = [GROUP]
    mockFetchCall.mockImplementation(() => callOf([ME]))
    show()

    await waitFor(() => {
      expect(tolds()).toContainEqual(
        expect.objectContaining({ roomId: '!g', title: 'General' })
      )
    })
    expect(
      screen.getByRole('dialog', {
        name: 'General',
        description: 'call.isCalling'
      })
    ).not.toBeNull()
  })

  it('a ring in a visible tab without the focus is not on screen: the system shows it', async () => {
    jest
      .spyOn(Document.prototype, 'visibilityState', 'get')
      .mockReturnValue('visible')
    jest.spyOn(document, 'hasFocus').mockReturnValue(false)
    show()

    await waitFor(() => {
      expect(tolds()).toContainEqual(
        expect.objectContaining({ roomId: '!a', isOnScreen: false })
      )
    })
  })

  it('a ring in a visible tab with the focus is on screen', async () => {
    jest
      .spyOn(Document.prototype, 'visibilityState', 'get')
      .mockReturnValue('visible')
    jest.spyOn(document, 'hasFocus').mockReturnValue(true)
    show()

    await waitFor(() => {
      expect(tolds()).toContainEqual(
        expect.objectContaining({ roomId: '!a', isOnScreen: true })
      )
    })
  })

  it('a ring in a hidden tab is not on screen, even with the focus', async () => {
    jest
      .spyOn(Document.prototype, 'visibilityState', 'get')
      .mockReturnValue('hidden')
    jest.spyOn(document, 'hasFocus').mockReturnValue(true)
    show()

    await waitFor(() => {
      expect(tolds()).toContainEqual(
        expect.objectContaining({ roomId: '!a', isOnScreen: false })
      )
    })
  })

  /*
   * The notification schedule (need of Clément, 2026-11-20): outside its
   * hours a call opens no window, does not ring and tells the system
   * nothing, as « Do not disturb » does (D652); within them, or when it
   * cannot be read, it rings. The moon is not involved. Only the clock of
   * `Date` is frozen: the timers run.
   */
  describe('with a notification schedule', () => {
    // Monday to Friday 09:00–18:00 in Paris
    const OFFICE = {
      enabled: true,
      timezone: 'Europe/Paris',
      days: [1, 2, 3, 4, 5],
      start: '09:00',
      end: '18:00'
    }
    // Mon 16/11/2026 20:00 Paris: after the hours
    const MONDAY_20 = '2026-11-16T19:00:00Z'
    // Mon 16/11/2026 10:00 Paris: within them
    const MONDAY_10 = '2026-11-16T09:00:00Z'
    // Mon 16/11/2026 08:00 Paris: before them
    const MONDAY_8 = '2026-11-16T07:00:00Z'

    const clockAt = (iso: string): void => {
      jest.useFakeTimers({
        now: new Date(iso),
        doNotFake: [
          'hrtime',
          'nextTick',
          'performance',
          'queueMicrotask',
          'requestAnimationFrame',
          'cancelAnimationFrame',
          'requestIdleCallback',
          'cancelIdleCallback',
          'setImmediate',
          'clearImmediate',
          'setInterval',
          'clearInterval',
          'setTimeout',
          'clearTimeout'
        ]
      })
    }

    beforeEach(() => {
      mockSchedule = OFFICE
    })

    afterEach(() => {
      mockSchedule = null
    })

    it('outside the hours, opens no window and tells the system nothing', async () => {
      clockAt(MONDAY_20)
      show()

      await settle()

      expect(screen.queryByTestId('answer-call')).toBeNull()
      expect(mockTell).not.toHaveBeenCalled()
    })

    it('outside the hours, the rest of the tab hears no ring', async () => {
      clockAt(MONDAY_20)
      renderWithTheme(
        <QueryClientProvider client={new QueryClient()}>
          <RingingProbe />
        </QueryClientProvider>
      )

      await settle()

      expect(screen.getByText('tab: quiet')).not.toBeNull()
    })

    it('within the hours, rings and tells the system', async () => {
      clockAt(MONDAY_10)
      show()

      expect(await ringShown()).not.toBeNull()
      await waitFor(() => {
        expect(mockTell).toHaveBeenCalled()
      })
    })

    it('a schedule turned off rings at any hour', async () => {
      clockAt(MONDAY_20)
      mockSchedule = { ...OFFICE, enabled: false }
      show()

      expect(await ringShown()).not.toBeNull()
    })

    it('rings when the schedule cannot be read: a call is never lost to an error', async () => {
      clockAt(MONDAY_20)
      jest
        .spyOn(mockApp.notifications, 'fetchNotificationSchedule')
        .mockRejectedValue(new Error('offline'))
      show(new QueryClient({ defaultOptions: { queries: { retry: false } } }))

      expect(await ringShown()).not.toBeNull()
    })

    it('outside the hours, the click of the user on a notification still answers', async () => {
      clockAt(MONDAY_20)
      askToAnswer('!a', ME)
      show()

      await waitFor(() => {
        expect(mockJoin).toHaveBeenCalledTimes(1)
      })
    })

    it('a tab opened before the hours rings for a call that comes within them', async () => {
      clockAt(MONDAY_8)
      mockRinging = []
      const client = new QueryClient()
      show(client)
      await settle()

      jest.setSystemTime(new Date(MONDAY_10))
      mockRinging = ['!a']
      await act(() => client.invalidateQueries())

      expect(await ringShown()).not.toBeNull()
    })
  })
})

/*
 * Need of 2026-11-11 (Clément, D657, D658): answering a ring joins through
 * the one decision of `useJoinCall`: in the frame of Meet only with the
 * switch `meetIframe` on, never under `/embed/`; the click on the system
 * notification (no click on the page) is the same answer, so the same
 * decision.
 */
describe('answering a ring and the frame of Meet', () => {
  const FLAG = 'twake-chat.dev.meetIframe'
  const inFrameOfTheAnswer = (): unknown => mockJoin.mock.calls[0]?.[5]

  beforeEach(() => {
    localStorage.clear()
    mockRinging = ['!a']
    mockActive = null
    mockRings = []
    mockRooms = [direct('!a')]
    mockMembers = []
    mockSyncState = 'ready'
    mockCurrentRoom = null
    mockHasCalls = true
    mockDoNotDisturb = false
    mockSearch = ''
    mockJoin.mockReset()
    mockJoin.mockResolvedValue({ ok: true })
    mockFetchCall.mockImplementation(() => callOf(['@pierre:t']))
    mockTell.mockImplementation(() => mockStopRing)
  })

  afterEach(() => {
    cancelAnswerRequest()
    window.history.pushState({}, '', '/')
    jest.restoreAllMocks()
  })

  const answerWithAClick = async (): Promise<void> => {
    fireEvent.click(await answerButton())
    await waitFor(() => {
      expect(mockJoin).toHaveBeenCalledTimes(1)
    })
  }

  it('switch off: the click answers as today, not in the frame', async () => {
    show()

    await answerWithAClick()

    expect(mockJoin.mock.calls[0]?.slice(0, 4)).toEqual([
      '!a',
      { withMicrophone: false, withCamera: false },
      true,
      'pointer'
    ])
    expect(inFrameOfTheAnswer()).not.toBe(true)
  })

  it('switch on: the click answers in the frame', async () => {
    localStorage.setItem(FLAG, 'true')
    show()

    await answerWithAClick()

    expect(mockJoin.mock.calls[0]?.[0]).toBe('!a')
    expect(inFrameOfTheAnswer()).toBe(true)
  })

  it('switch on, the answer of the system notification: in the frame too', async () => {
    localStorage.setItem(FLAG, 'true')
    askToAnswer('!a', ME)
    show()

    await waitFor(() => {
      expect(mockJoin).toHaveBeenCalledTimes(1)
    })
    expect(inFrameOfTheAnswer()).toBe(true)
  })

  it('switch off, the answer of the system notification: not in the frame', async () => {
    askToAnswer('!a', ME)
    show()

    await waitFor(() => {
      expect(mockJoin).toHaveBeenCalledTimes(1)
    })
    expect(inFrameOfTheAnswer()).not.toBe(true)
  })

  it('switch on, in the frame of Twake Space (/embed/): not in the frame of Meet', async () => {
    localStorage.setItem(FLAG, 'true')
    window.history.pushState({}, '', '/embed/rooms/!a')
    show(new QueryClient(), { isEmbedded: true })

    await answerWithAClick()

    expect(inFrameOfTheAnswer()).not.toBe(true)
  })
})
