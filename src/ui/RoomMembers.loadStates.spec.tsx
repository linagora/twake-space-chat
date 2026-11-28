/** @jest-environment jsdom */
import {
  QueryClient,
  QueryClientProvider,
  onlineManager
} from '@tanstack/react-query'
import { act, fireEvent, screen } from '@testing-library/react'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp } from '@/app/createChatApp'
import { I18nProvider } from '@/app/i18n'
import { NO_PERMISSIONS, type RoomMemberDetail } from '@/domain/roomManagement'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'
import { renderWithTheme } from '@/test/renderWithTheme'

import { RoomMembers } from './RoomMembers'
import { ChatAppProvider } from './chatAppContext'

// Issue #1361 (twake-frontperf, 2026-11-20): while /members hung or failed,
// the Members tab of the room info drew an empty list, with no spinner, no
// error and no way to try again, and stayed so after the network was back.
// The need: a spinner while the members load, an error with « Retry » when
// the load fails (or exceeds its time limit, which the adapter turns into a
// failure), and the members once the load succeeds again, on « Retry » or
// when the network is back.

jest.mock('react-router', () => ({
  useSearchParams: () => [new URLSearchParams(), jest.fn()]
}))

const ROOM = '!r:localhost'
const ME = '@me:localhost'
const BOB: RoomMemberDetail = {
  userId: '@bob:localhost',
  name: 'Bob',
  avatarUrl: null,
  powerLevel: 0,
  role: 'member',
  isInvited: false,
  isBot: false,
  isReadOnly: false,
  isCreator: false,
  isOwner: false
}

/** The Members tab, served by a port whose `fetchMembers` the test drives. */
function show(fetchMembers: InMemoryRoomManagement['fetchMembers']): jest.Mock {
  const rooms = new InMemoryRoomManagement(ME)
  const spy = jest.fn(fetchMembers)
  rooms.fetchMembers = spy
  showWith(rooms)
  return spy
}

/** The Members tab, served by the in-memory port as it is. */
function showWith(rooms: InMemoryRoomManagement): void {
  rooms.permissions.set(ROOM, { ...NO_PERMISSIONS, ownPowerLevel: 100 })
  const app = createChatApp({
    ...chatPorts(new InMemoryChatRepository({})),
    roomManagement: rooms,
    encryption: new InMemoryEncryption({ validKey: 'k' }),
    verification: new InMemoryEncryption({ validKey: 'k' }),
    analytics: new InMemoryAnalytics()
  })
  renderWithTheme(
    // The client of the app does not retry on its own (src/app/main.tsx)
    <QueryClientProvider
      client={
        new QueryClient({
          defaultOptions: {
            queries: { retry: false, refetchOnWindowFocus: false }
          }
        })
      }
    >
      <I18nProvider lang="en">
        <ChatAppProvider value={{ app, accountKey: ME, userId: ME }}>
          <RoomMembers roomId={ROOM} />
        </ChatAppProvider>
      </I18nProvider>
    </QueryClientProvider>
  )
}

const never = (): Promise<readonly RoomMemberDetail[]> =>
  new Promise(() => undefined)
const failing = (): Promise<readonly RoomMemberDetail[]> =>
  Promise.reject(new Error('members request timed out'))
const withBob = (): Promise<readonly RoomMemberDetail[]> =>
  Promise.resolve([BOB])

afterEach(() => {
  onlineManager.setOnline(true)
})

describe('RoomMembers while the members load or fail (#1361)', () => {
  it('shows a spinner, named for screen readers, while the members load', () => {
    show(never)

    expect(screen.getByRole('progressbar', { name: /loading/i })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull()
  })

  it('says the members could not be loaded and offers « Retry » when the load fails', async () => {
    show(failing)

    expect(await screen.findByRole('button', { name: 'Retry' })).toBeTruthy()
    expect(screen.getByText(/could not be loaded/i)).toBeTruthy()
    // A failure is not drawn as a room with nobody in it, nor as loading
    expect(screen.queryByTestId('member')).toBeNull()
    expect(screen.queryByRole('progressbar')).toBeNull()
  })

  it('loads the members again on « Retry » and shows them', async () => {
    const fetchMembers = show(failing)
    const retry = await screen.findByRole('button', { name: 'Retry' })
    // The server answers again
    fetchMembers.mockImplementation(withBob)

    fireEvent.click(retry)

    expect(await screen.findByText('Bob')).toBeTruthy()
    expect(screen.queryByText(/could not be loaded/i)).toBeNull()
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull()
  })

  it('loads the members again once the network is back', async () => {
    const fetchMembers = show(failing)
    await screen.findByRole('button', { name: 'Retry' })
    fetchMembers.mockImplementation(withBob)

    act(() => {
      onlineManager.setOnline(false)
    })
    act(() => {
      onlineManager.setOnline(true)
    })

    expect(await screen.findByText('Bob')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull()
  })

  it('announces that the members could not be loaded to screen readers', async () => {
    show(failing)

    expect((await screen.findByRole('alert')).textContent).toMatch(
      /could not be loaded/i
    )
  })

  it('keeps the keyboard focus on the tab, not on the page, while « Retry » loads again', async () => {
    const fetchMembers = show(failing)
    const retry = await screen.findByRole('button', { name: 'Retry' })
    fetchMembers.mockImplementation(never)

    retry.focus()
    fireEvent.click(retry)

    expect(await screen.findByRole('progressbar')).toBeTruthy()
    expect(document.activeElement).not.toBe(document.body)
  })

  it('keeps the keyboard focus on the tab, not on the page, once « Retry » shows the members', async () => {
    const fetchMembers = show(failing)
    const retry = await screen.findByRole('button', { name: 'Retry' })
    fetchMembers.mockImplementation(withBob)

    retry.focus()
    fireEvent.click(retry)

    expect(await screen.findByText('Bob')).toBeTruthy()
    expect(document.activeElement).not.toBe(document.body)
  })

  // Decision of 2026-11-28: the other screens get the members already known
  // when /members fails; the Members tab alone asks strictly and says so.
  it('says the members could not be loaded rather than show the ones already known as all', async () => {
    const rooms = new InMemoryRoomManagement(ME)
    rooms.members.set(ROOM, [BOB])
    rooms.membersUnreadable.add(ROOM)
    showWith(rooms)

    expect(await screen.findByRole('button', { name: 'Retry' })).toBeTruthy()
    expect(screen.getByText(/could not be loaded/i)).toBeTruthy()
    expect(screen.queryByText('Bob')).toBeNull()
  })
})
