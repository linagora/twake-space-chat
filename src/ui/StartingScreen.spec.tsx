/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, fireEvent, screen, within } from '@testing-library/react'

import { keepLastRooms } from '@/app/lastRooms'
import { renderWithTheme } from '@/test/renderWithTheme'

import { StartingScreen } from './StartingScreen'

const mockT = (key: string): string => key
jest.mock('./useI18n', () => ({
  useI18n: () => ({ t: mockT, lang: 'en' })
}))
jest.mock('@/ds/SplashLoader/SplashLoader', () => ({
  SplashLoader: ({ isStill }: { isStill: boolean }) => (
    <div data-testid="starting" data-still={String(isStill)} />
  )
}))
jest.mock('@/ds/SidebarHeader/SidebarHeader', () => ({
  SidebarHeader: () => null
}))

const HS = 'https://hs.test'
const ALICE = '@alice:hs.test'

async function start(path: string, isKnown = true): Promise<void> {
  window.history.replaceState(null, '', path)
  renderWithTheme(
    <QueryClientProvider client={new QueryClient()}>
      <StartingScreen
        homeserverUrl={HS}
        lastRoomsOf={isKnown ? { userId: ALICE, homeserverUrl: HS } : undefined}
      />
    </QueryClientProvider>
  )
  await act(async () => {
    await import('./lastRoomsParts')
  })
}

const names = (): string[] =>
  screen
    .queryAllByTestId('last-room-row')
    .map(row => within(row).getByTestId('room-name').textContent)

describe('StartingScreen', () => {
  beforeEach(() => {
    Element.prototype.scrollIntoView = () => undefined
    localStorage.clear()
    sessionStorage.clear()
    keepLastRooms(ALICE, {
      view: 'all',
      isFramed: false,
      sections: [
        {
          rooms: [
            { id: '!a:hs', name: 'Alpha' },
            { id: '!b:hs', name: 'Beta', isEncrypted: true }
          ]
        }
      ]
    })
  })

  it('shows the last rooms in their order, without a count', async () => {
    await start('/')

    expect(names()).toEqual(['Alpha', 'Beta'])
    expect(screen.queryByTestId('unread-badge')).toBeNull()
    expect(screen.queryByTestId('starting')).toBeNull()
  })

  it('draws the rows of one window, and as far as the open room', async () => {
    const rooms = Array.from({ length: 40 }, (_, index) => ({
      id: `!${String(index)}:hs`,
      name: `Room ${String(index)}`
    }))
    keepLastRooms(ALICE, {
      view: 'all',
      isFramed: false,
      sections: [{ rooms }]
    })
    await start('/')
    const fitting = names().length
    expect(fitting).toBeGreaterThan(5)
    expect(fitting).toBeLessThan(20)
    cleanup()

    await start(`/rooms/${encodeURIComponent('!30:hs')}`)
    expect(names()).toHaveLength(31)
  })

  it('a pressed row becomes the address the app opens on', async () => {
    await start('/')
    fireEvent.click(screen.getByText('Beta'))

    expect(window.location.pathname).toBe(
      `/rooms/${encodeURIComponent('!b:hs')}`
    )
    const row = screen.getAllByTestId('last-room-row')[1]
    expect(row?.getAttribute('aria-current')).toBe('page')
  })

  it('keeps the list on screen when another tab is chosen', async () => {
    await start('/')
    fireEvent.click(screen.getByTestId('nav-contacts'))

    expect(window.location.pathname).toBe('/contacts')
    expect(names()).toEqual(['Alpha', 'Beta'])
  })

  it.each([
    '/settings',
    '/activity',
    '/rooms/!a:hs/contacts',
    '/embed/rooms/!a'
  ])('shows the splash at %s, which is not the room list', async path => {
    await start(path)
    expect(screen.queryByTestId('starting')).not.toBeNull()
    expect(names()).toEqual([])
  })

  it('shows the splash when the list was left on another view', async () => {
    sessionStorage.setItem(`twake-chat.room-list-view:${ALICE}`, 'directs')
    await start('/')
    expect(screen.queryByTestId('starting')).not.toBeNull()
  })

  it('shows no row while no account is known', async () => {
    await start('/', false)
    expect(names()).toEqual([])
    expect(screen.getByTestId('starting').dataset.still).toBe('true')
  })

  it('plays the splash when there is no list to wait for', async () => {
    localStorage.clear()
    await start('/', false)
    expect(screen.getByTestId('starting').dataset.still).toBe('false')
  })
})
