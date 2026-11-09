/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, screen, waitFor } from '@testing-library/react'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp } from '@/app/createChatApp'
import { NO_PERMISSIONS } from '@/domain/roomManagement'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryDirectory } from '@/test/fakes/InMemoryDirectory'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryPresence } from '@/test/fakes/InMemoryPresence'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'
import { renderWithTheme } from '@/test/renderWithTheme'
import { withToasts } from '@/test/withToasts'

import { ProfilePanel } from './ProfilePanel'
import { ChatAppProvider } from './chatAppContext'

jest.mock('react-router', () => ({
  useNavigate: () => () => undefined,
  useLocation: () => ({ pathname: '/' }),
  useSearchParams: () => [new URLSearchParams(), () => undefined]
}))
jest.mock('@/app/session', () => ({}))
jest.mock('./AppFrame', () => ({
  useOwnProfile: () => ({ name: 'Me', mxcUrl: null })
}))
jest.mock('./useMediaUrl', () => ({
  useMediaUrl: (mxcUrl: string | null) => (mxcUrl ? `blob:${mxcUrl}` : null)
}))
jest.mock('./useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key, lang: 'en' })
}))

function renderProfile(
  avatarUrl: string | null = null,
  status: string | null = null,
  directory?: InMemoryDirectory
): void {
  const rooms = new InMemoryRoomManagement('@a:localhost')
  rooms.members.set('!r', [
    {
      userId: '@bob:localhost',
      name: 'Bob',
      avatarUrl,
      powerLevel: 0,
      role: 'member',
      isInvited: false
    }
  ] as never)
  rooms.permissions.set('!r', {
    ...NO_PERMISSIONS,
    canRemove: true,
    ownPowerLevel: 100
  })
  const presence = new InMemoryPresence()
  if (status !== null) presence.statuses.set('@bob:localhost', status)
  const app = createChatApp({
    ...chatPorts(new InMemoryChatRepository({})),
    roomManagement: rooms,
    encryption: new InMemoryEncryption({ validKey: 'k' }),
    verification: new InMemoryEncryption({ validKey: 'k' }),
    analytics: new InMemoryAnalytics(),
    presence,
    ...(directory && { directory })
  })
  renderWithTheme(
    <QueryClientProvider client={new QueryClient()}>
      <ChatAppProvider
        value={{ app, accountKey: '@a:localhost', userId: '@a:localhost' }}
      >
        {withToasts(
          <ProfilePanel
            roomId="!r"
            userId="@bob:localhost"
            onClose={() => undefined}
            onMention={() => undefined}
          />
        )}
      </ChatAppProvider>
    </QueryClientProvider>
  )
}

describe('ProfilePanel', () => {
  it('offers to remove a member just before blocking, not first', async () => {
    renderProfile()

    const remove = await screen.findByTestId('profile-remove')
    const block = screen.getByTestId('profile-ignore')
    expect(remove.nextElementSibling).toBe(block)
  })

  it('shows the picture of a member, not their initials', async () => {
    renderProfile('mxc://server/bob')

    await screen.findByTestId('profile-remove')
    await waitFor(() => {
      expect(
        document.querySelector('img[src="blob:mxc://server/bob"]')
      ).not.toBeNull()
    })
  })

  // Bob, 2026-11-09: « MMMMHHHH… », 100 characters with no space, ran out of
  // « Contact info ». Another client may still set a status longer than 60:
  // it shows whole, broken over lines inside the pane
  it('a long status with no space in it breaks over lines, never past the pane', async () => {
    const status = 'MMMMHHHH'.repeat(10)
    renderProfile(null, status)

    const shown = await screen.findByTestId('profile-status')
    expect(shown.textContent).toBe(status)
    expect(breaksAnywhere(shown)).toBe(true)
  })
})

// The toast of a contact added from a profile (D333, Dxxx): it says so, and
// goes after the one duration of a toast without action
describe('the toast of a contact added from a profile', () => {
  async function wait(ms: number): Promise<void> {
    await act(async () => {
      await jest.advanceTimersByTimeAsync(ms)
    })
    await act(async () => {
      await jest.advanceTimersByTimeAsync(0)
    })
  }

  async function addBob(): Promise<void> {
    renderProfile(null, null, new InMemoryDirectory({}))
    fireEvent.click(await screen.findByTestId('profile-more'))
    const item = await screen.findByTestId('profile-contact')
    // The time of the toast is counted from here
    jest.useFakeTimers()
    fireEvent.click(item)
    await wait(300)
  }

  afterEach(() => {
    jest.useRealTimers()
  })

  it('says the person was added to the contacts', async () => {
    await addBob()
    expect(screen.queryByText('profile.contactAdded')).not.toBe(null)
  })

  it('goes after the one duration of a toast without action', async () => {
    await addBob()
    await wait(3200)
    expect(screen.queryByText('profile.contactAdded')).not.toBe(null)
    await wait(1000)
    expect(screen.queryByText('profile.contactAdded')).toBe(null)
  })
})

/**
 * Whether a word too long for its line is broken: `overflow-wrap` or
 * `word-break` on the text or what holds it (both are inherited).
 */
function breaksAnywhere(element: HTMLElement): boolean {
  for (let at: HTMLElement | null = element; at; at = at.parentElement) {
    const style = getComputedStyle(at)
    const wrap = style.getPropertyValue('overflow-wrap')
    const wordWrap = style.getPropertyValue('word-wrap')
    const wordBreak = style.getPropertyValue('word-break')
    if (['anywhere', 'break-word'].includes(wrap)) return true
    if (wordWrap === 'break-word') return true
    if (['break-all', 'break-word'].includes(wordBreak)) return true
  }
  return false
}
