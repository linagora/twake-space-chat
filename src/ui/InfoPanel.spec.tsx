/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp } from '@/app/createChatApp'
import { type RoomInfo } from '@/domain/message'
import { type Room } from '@/domain/room'
import { NO_PERMISSIONS } from '@/domain/roomManagement'
import { HERO_AVATAR_SIZE } from '@/ds/heroAvatar'
import { aRoom } from '@/test/builders'
import { px } from '@/test/cssPx'
import { InMemoryCallMedia, InMemoryCalls } from '@/test/fakes/InMemoryCalls'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'
import { stubMediaBrowser } from '@/test/renderInChatApp'
import { renderWithTheme } from '@/test/renderWithTheme'

import { InfoPanel } from './InfoPanel'
import { ChatAppProvider } from './chatAppContext'

// react-router ships as ES modules only
jest.mock('react-router', () => ({
  useLocation: () => ({ pathname: '/', search: '', state: null, key: 'k' }),
  useNavigate: () => () => undefined,
  useSearchParams: () => [new URLSearchParams(), () => undefined],
  useMatch: () => null,
  useParams: () => ({}),
  useNavigationType: () => 'POP',
  NavigationType: { Replace: 'REPLACE', Pop: 'POP', Push: 'PUSH' }
}))
jest.mock('./useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key, lang: 'en' })
}))

const ME = '@me:test'
const ROOM = '!room:test'

const info: RoomInfo = {
  roomId: ROOM,
  name: 'Announcements',
  avatarUrl: null,
  memberCount: 3,
  description: null,
  shareAlias: null,
  notificationLevel: 'all'
}

/** A channel only moderators (level 50) post in; the user has level 0 or 50. */
function setup({
  mayPost,
  isCallOngoing = false,
  hasCalls = true,
  avatarUrl = null
}: {
  mayPost: boolean
  isCallOngoing?: boolean
  /** Off: a deployment without CALLS_ENABLED (D855). */
  hasCalls?: boolean
  avatarUrl?: string | null
}): void {
  stubMediaBrowser()
  const room: Room = aRoom({
    id: ROOM,
    name: 'Announcements',
    kind: mayPost ? 'discussion' : 'broadcast',
    postPowerLevel: 50
  })
  const repository = new InMemoryChatRepository({
    rooms: [room],
    infos: [{ ...info, avatarUrl }],
    messages: { [ROOM]: [] }
  })
  if (avatarUrl) {
    repository.media.set(avatarUrl, {
      data: new Uint8Array([0]),
      mimeType: 'image/png'
    })
  }
  repository.syncState = 'ready'
  const roomManagement = new InMemoryRoomManagement(ME)
  roomManagement.permissions.set(ROOM, {
    ...NO_PERMISSIONS,
    ownPowerLevel: mayPost ? 50 : 0
  })
  const calls = new InMemoryCalls()
  if (isCallOngoing) {
    calls.members.set(ROOM, [{ userId: '@peer:test', deviceId: 'D' }])
  }
  const app = createChatApp({
    ...chatPorts(repository),
    roomManagement,
    encryption: new InMemoryEncryption({ validKey: 'k' }),
    verification: new InMemoryEncryption({ validKey: 'k' }),
    analytics: new InMemoryAnalytics(),
    ...(hasCalls ? { calls, callMedia: new InMemoryCallMedia() } : {})
  })
  renderWithTheme(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <ChatAppProvider value={{ app, accountKey: ME, userId: ME }}>
        <InfoPanel roomId={ROOM} onClose={() => undefined} />
      </ChatAppProvider>
    </QueryClientProvider>
  )
}

/** The tiles are drawn once the room and its rights are read. */
const tilesShown = (): Promise<HTMLElement> =>
  screen.findByTestId('info-search')

describe('InfoPanel Video tile', () => {
  it('is offered where the user may post', async () => {
    setup({ mayPost: true })

    await tilesShown()
    await waitFor(() => {
      expect(screen.getByTestId('info-video')).toBeTruthy()
    })
  })

  it('is not offered in a channel the user can only read, with no call going', async () => {
    setup({ mayPost: false })

    await tilesShown()
    // Rights are read after the room: give them the time to settle
    await waitFor(() => {
      expect(screen.queryByTestId('info-video')).toBeNull()
    })
    await new Promise(resolve => setTimeout(resolve, 50))
    expect(screen.queryByTestId('info-video')).toBeNull()
  })

  it('is not offered without calls (D855), even where the user may post', async () => {
    setup({ mayPost: true, hasCalls: false })

    await tilesShown()
    await new Promise(resolve => setTimeout(resolve, 50))
    expect(screen.queryByTestId('info-video')).toBeNull()
  })

  it('is offered in a read-only channel while a call is going, to join it', async () => {
    setup({ mayPost: false, isCallOngoing: true })

    await tilesShown()
    expect(await screen.findByTestId('info-video')).toBeTruthy()
  })
})

describe('InfoPanel hero avatar', () => {
  it('opens the room picture over the info and closes from the backdrop', async () => {
    setup({ mayPost: true, avatarUrl: 'mxc://test/room' })
    await tilesShown()
    const panel = screen.getByTestId('info-panel')
    const members = within(panel).getByText('info.members')
    fireEvent.click(
      within(panel).getByRole('button', { name: 'info.photoLarge' })
    )

    const dialog = await screen.findByRole('dialog', {
      name: 'info.photoLarge'
    })
    expect(
      await within(dialog).findByRole('img', { name: 'Announcements' })
    ).toBeTruthy()
    expect(within(panel).getByText('info.members')).toBe(members)
    expect(panel.contains(dialog)).toBe(false)

    fireEvent.click(screen.getByTestId('avatar-preview-backdrop'))
    expect(screen.queryByRole('dialog', { name: 'info.photoLarge' })).toBeNull()
    expect(within(panel).getByText('info.members')).toBe(members)
  })

  // Feedback 2026-11-19: Group info and Contact info show their avatar at
  // the same size, one setting shared by both.
  it('is drawn at the size shared with the contact info', async () => {
    setup({ mayPost: true })

    await tilesShown()
    const widths = Array.from(
      document.querySelectorAll<HTMLElement>('.MuiAvatar-root')
    ).map(el => px(getComputedStyle(el).width))
    expect(Math.max(...widths)).toBe(HERO_AVATAR_SIZE)
  })
})
