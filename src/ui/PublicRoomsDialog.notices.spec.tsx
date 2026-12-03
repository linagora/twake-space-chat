/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'

import { type PublicRoom } from '@/domain/roomManagement'
import { renderWithTheme } from '@/test/renderWithTheme'
import { withToasts } from '@/test/withToasts'

import { PublicRoomsDialog } from './PublicRoomsDialog'

/*
 * Emil audit, 2026-12-03 (layout-shift): what a join says (it failed, or a
 * request was sent on approval) is said in a toast (D636, one toast host),
 * never in an alert inserted above the list just clicked, which would push
 * the row under the pointer. The dialog stays open.
 */

// react-router 8 is ES modules only, which Jest cannot run as CommonJS
jest.mock('react-router', () => ({ useNavigate: () => jest.fn() }))
jest.mock('./useI18n', () => ({
  useI18n: () => ({
    t: (key: string) => key,
    lang: 'en'
  })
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
const onApproval: PublicRoom = {
  ...room,
  name: 'Ask first',
  access: 'approval'
}

let shown: PublicRoom = room
let joined: { ok: boolean } = { ok: false }
const mockApp = {
  tracking: { trackUiAction: () => undefined },
  rooms: {
    fetchAllPublicRooms: () => Promise.resolve([shown]),
    fetchRoomList: () => Promise.resolve([]),
    joinRoom: () => Promise.resolve(joined)
  },
  pages: { followPage: () => Promise.resolve(joined) }
}
jest.mock('./chatAppContext', () => ({
  useChatApp: () => ({ app: mockApp, accountKey: 'account' })
}))

async function clickRoom(name: string): Promise<void> {
  const onClose = jest.fn()
  renderWithTheme(
    <QueryClientProvider client={new QueryClient()}>
      {withToasts(
        <PublicRoomsDialog joinedIds={new Set()} onClose={onClose} />
      )}
    </QueryClientProvider>
  )
  fireEvent.click(await screen.findByText(name))
  await act(async () => {
    await new Promise(resolve => setTimeout(resolve, 20))
  })
  expect(onClose).not.toHaveBeenCalled()
}

describe('PublicRoomsDialog, what a join says', () => {
  it('says a failed join in a toast, not in an alert inside the dialog', async () => {
    shown = room
    joined = { ok: false }
    await clickRoom('Public one')

    expect(await screen.findByText('switcher.joinFailed')).toBeTruthy()
    const dialog = screen.getByTestId('public-rooms-dialog')
    expect(within(dialog).queryByText('switcher.joinFailed')).toBeNull()
    expect(within(dialog).queryByRole('alert')).toBeNull()
  })

  it('says a request sent on approval in a toast, not in a notice inside the dialog', async () => {
    shown = onApproval
    joined = { ok: true }
    await clickRoom('Ask first')

    expect(await screen.findByText('switcher.asked')).toBeTruthy()
    const dialog = screen.getByTestId('public-rooms-dialog')
    expect(within(dialog).queryByText('switcher.asked')).toBeNull()
    expect(within(dialog).queryByRole('status')).toBeNull()
    expect(screen.getByTestId('public-rooms-dialog')).toBeTruthy()
  })

  // An error stays after a click elsewhere, a toast of information goes (D636)
  it('keeps a failed join on screen after a click elsewhere', async () => {
    shown = room
    joined = { ok: false }
    await clickRoom('Public one')
    await screen.findByText('switcher.joinFailed')
    await act(async () => {
      await new Promise(resolve => setTimeout(resolve, 0))
    })

    fireEvent.click(document.body)
    await act(async () => {
      await new Promise(resolve => setTimeout(resolve, 50))
    })

    expect(screen.queryByText('switcher.joinFailed')).not.toBeNull()
  })

  it('lets a request sent on approval go on a click elsewhere', async () => {
    shown = onApproval
    joined = { ok: true }
    await clickRoom('Ask first')
    await screen.findByText('switcher.asked')
    await act(async () => {
      await new Promise(resolve => setTimeout(resolve, 0))
    })

    fireEvent.click(document.body)

    await waitFor(() => {
      expect(screen.queryByText('switcher.asked')).toBeNull()
    })
  })
})
