/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, screen, waitFor } from '@testing-library/react'

import { renderWithTheme } from '@/test/renderWithTheme'

import { InvitesSection } from './InvitesSection'

const mockNavigate = jest.fn()
jest.mock('react-router', () => ({ useNavigate: () => mockNavigate }))
jest.mock('./useI18n', () => ({
  useI18n: () => ({
    t: (key: string, values?: { name?: string }) =>
      values?.name ? `${key} ${values.name}` : key,
    lang: 'en'
  })
}))
const mockApp = {
  rooms: { fetchInvites: jest.fn(), answerInvite: jest.fn() }
}
jest.mock('./chatAppContext', () => ({
  useChatApp: () => ({ app: mockApp, accountKey: 'account' })
}))

const invite = {
  roomId: '!far:matrix.org',
  name: 'Far room',
  inviterId: '@eve:matrix.org',
  isExternal: true,
  isSpace: false,
  isDirect: false
}

function renderSection(): void {
  renderWithTheme(
    <QueryClientProvider client={new QueryClient()}>
      <InvitesSection />
    </QueryClientProvider>
  )
}

describe('InvitesSection', () => {
  beforeEach(() => {
    mockNavigate.mockClear()
    mockApp.rooms.answerInvite.mockReset()
    mockApp.rooms.fetchInvites.mockResolvedValue([invite])
  })

  it('shows nothing without an invitation to answer', async () => {
    mockApp.rooms.fetchInvites.mockResolvedValue([])
    renderSection()

    await waitFor(() => {
      expect(mockApp.rooms.fetchInvites).toHaveBeenCalled()
    })
    expect(screen.queryByTestId('invites')).toBeNull()
  })

  it('names the inviter by the Matrix id, which tells the server', async () => {
    renderSection()

    const row = await screen.findByTestId('invite')
    expect(row.textContent).toContain('Far room')
    expect(row.textContent).toContain('@eve:matrix.org')
  })

  it('opens the room once joined', async () => {
    mockApp.rooms.answerInvite.mockResolvedValue({ ok: true })
    renderSection()

    fireEvent.click(await screen.findByTestId('invite-accept'))

    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith(
        `/rooms/${encodeURIComponent(invite.roomId)}`
      )
    })
    expect(mockApp.rooms.answerInvite).toHaveBeenCalledWith(
      invite.roomId,
      true,
      'pointer'
    )
  })

  it('declines without opening anything', async () => {
    mockApp.rooms.answerInvite.mockResolvedValue({ ok: true })
    renderSection()

    fireEvent.click(await screen.findByTestId('invite-decline'))

    await waitFor(() => {
      expect(mockApp.rooms.answerInvite).toHaveBeenCalledWith(
        invite.roomId,
        false,
        'pointer'
      )
    })
    expect(mockNavigate).not.toHaveBeenCalled()
  })

  it('says so when the join fails, and keeps the invitation', async () => {
    mockApp.rooms.answerInvite.mockResolvedValue({
      ok: false,
      error: 'forbidden'
    })
    renderSection()

    fireEvent.click(await screen.findByTestId('invite-accept'))

    expect(await screen.findByRole('alert')).toBeTruthy()
    expect(screen.getByTestId('invite')).toBeTruthy()
    expect(mockNavigate).not.toHaveBeenCalled()
  })
})
