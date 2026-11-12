/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, screen } from '@testing-library/react'

import { type PublicRoom } from '@/domain/roomManagement'
import { renderWithTheme } from '@/test/renderWithTheme'

import { PublicRoomsDialog } from './PublicRoomsDialog'

/*
 * Need of 2026-11-11: an Enter that confirms an IME candidate in the search
 * field must not join the chosen public room; a plain Enter still does.
 */

// react-router 8 is ES modules only, which Jest cannot run as CommonJS
const mockNavigate = jest.fn()
jest.mock('react-router', () => ({
  useNavigate: () => mockNavigate
}))
jest.mock('./useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key, lang: 'en' })
}))

const room: PublicRoom = {
  roomId: '!pub:x',
  alias: null,
  name: 'Public one',
  topic: null,
  memberCount: 3,
  access: 'open',
  kind: 'channel'
}
const mockJoin = jest.fn(() => Promise.resolve({ ok: true as const }))
const mockApp = {
  tracking: { trackUiAction: () => undefined },
  rooms: {
    fetchAllPublicRooms: () => Promise.resolve([room]),
    fetchRoomList: () => Promise.resolve([]),
    joinRoom: mockJoin
  },
  pages: { followPage: jest.fn() }
}
jest.mock('./chatAppContext', () => ({
  useChatApp: () => ({ app: mockApp, accountKey: 'account' })
}))

async function openDialog(): Promise<HTMLElement> {
  mockJoin.mockClear()
  renderWithTheme(
    <QueryClientProvider client={new QueryClient()}>
      <PublicRoomsDialog joinedIds={new Set()} onClose={() => undefined} />
    </QueryClientProvider>
  )
  await screen.findByText('Public one')
  return screen.getByRole('combobox')
}

const settle = (): Promise<void> =>
  act(async () => {
    await new Promise(resolve => setTimeout(resolve, 20))
  })

describe('PublicRoomsDialog, Enter and the IME', () => {
  it('a plain Enter joins the chosen room', async () => {
    const box = await openDialog()
    fireEvent.keyDown(box, { key: 'Enter' })
    await settle()
    expect(mockJoin).toHaveBeenCalledTimes(1)
  })

  it('an Enter that confirms a candidate (isComposing) joins nothing', async () => {
    const box = await openDialog()
    fireEvent.keyDown(box, { key: 'Enter', isComposing: true })
    await settle()
    expect(mockJoin).not.toHaveBeenCalled()
  })

  it('Safari: an Enter that confirms a candidate (keyCode 229, isComposing false) joins nothing', async () => {
    const box = await openDialog()
    fireEvent.keyDown(box, { key: 'Enter', keyCode: 229, isComposing: false })
    await settle()
    expect(mockJoin).not.toHaveBeenCalled()
  })
})
