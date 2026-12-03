/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'

import { UNFOLD } from '@/ds/motion'
import { withAncestors } from '@/test/motion'
import { renderWithTheme } from '@/test/renderWithTheme'

import { InvitesSection } from './InvitesSection'
import { invitesQuery } from './queries'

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

// D34: an invitation that arrives while the list is shown unfolds (what
// unfolds does so in 200 ms, `UNFOLD`); the ones already there when the
// section is drawn are just there.
describe('InvitesSection, its motion', () => {
  const second = { ...invite, roomId: '!near:matrix.org', name: 'Near room' }

  /** The longest time any element around the row takes to change. */
  const unfoldMs = (row: HTMLElement): number =>
    Math.max(
      0,
      ...withAncestors(row).map(at => {
        const ms = getComputedStyle(at).transitionDuration
        return ms.endsWith('ms') ? parseFloat(ms) : parseFloat(ms) * 1000 || 0
      })
    )

  const rowOf = (name: string): HTMLElement => {
    const row = within(screen.getByTestId('invites'))
      .getAllByTestId('invite')
      .find(r => r.textContent.includes(name))
    if (!row) throw new Error(`no invitation row for ${name}`)
    return row
  }

  it('unfolds an invitation that arrives while the list is shown', async () => {
    mockApp.rooms.fetchInvites.mockResolvedValue([invite])
    const client = new QueryClient()
    renderWithTheme(
      <QueryClientProvider client={client}>
        <InvitesSection />
      </QueryClientProvider>
    )
    await screen.findByText('Far room', { exact: false })

    act(() => {
      client.setQueryData(invitesQuery(mockApp as never, 'account').queryKey, [
        invite,
        second
      ])
    })
    // TanStack Query tells its observers in a setTimeout(0)
    await screen.findByText('Near room', { exact: false })

    expect(unfoldMs(rowOf('Near room'))).toBe(UNFOLD.timeout)
  })

  it('does not unfold the invitations already there when the list is drawn', async () => {
    mockApp.rooms.fetchInvites.mockResolvedValue([invite, second])
    const client = new QueryClient()
    client.setQueryData(invitesQuery(mockApp as never, 'account').queryKey, [
      invite,
      second
    ])
    renderWithTheme(
      <QueryClientProvider client={client}>
        <InvitesSection />
      </QueryClientProvider>
    )

    await screen.findByText('Near room', { exact: false })

    expect(unfoldMs(rowOf('Far room'))).toBe(0)
    expect(unfoldMs(rowOf('Near room'))).toBe(0)
  })

  it('does not unfold the invitations that come with the first answer of the server', async () => {
    mockApp.rooms.fetchInvites.mockResolvedValue([invite, second])
    renderSection()

    await screen.findByText('Near room', { exact: false })

    expect(unfoldMs(rowOf('Far room'))).toBe(0)
  })
})
