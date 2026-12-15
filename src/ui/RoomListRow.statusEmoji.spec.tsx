/** @jest-environment jsdom */
// Clément, 2026-12-15: the status of a person is more visible. The row of a
// direct room shows the emoji of the status of the other person after the
// name; a group has none.
import { screen } from '@testing-library/react'

import { type RoomListEntry } from '@/application/ports/RoomListCache'
import { aRoom } from '@/test/builders'
import { stubMediaBrowser } from '@/test/renderInChatApp'
import { renderWithStatuses } from '@/test/renderWithStatuses'

import { RoomListRow } from './RoomListRow'

jest.mock('./useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key, lang: 'en' })
}))
jest.mock('./RoomRowMenu', () => ({ RoomRowMenu: () => null }))
jest.mock('./VoiceRooms', () => ({ VoiceParticipants: () => null }))

const ANN = '@ann:x'

beforeAll(() => {
  stubMediaBrowser()
  // @ts-expect-error -- jsdom has none; the stub of the media is removed
  delete globalThis.IntersectionObserver
})

function renderRow(
  room: ReturnType<typeof aRoom>,
  statuses: Record<string, string>
): void {
  const entry: RoomListEntry = {
    room,
    unread: { unreadCount: 0, mentionCount: 0 },
    lastActivityAt: 1,
    lastMessage: null,
    notificationLevel: 'all'
  }
  renderWithStatuses(
    <RoomListRow
      entry={entry}
      depth={0}
      isDense={false}
      query=""
      time={undefined}
      clock="24h"
      detail={undefined}
      isSelected={false}
      actions={{
        open: () => undefined,
        select: () => undefined,
        left: () => undefined,
        fold: () => undefined,
        addTo: () => undefined
      }}
    />,
    statuses
  )
}

const direct = aRoom({
  id: '!dm:x',
  name: 'Ann Lee',
  kind: 'direct',
  directUserId: ANN
})

describe('RoomListRow, the emoji of the status of the other person', () => {
  it('shows the emoji after the name in a direct room', async () => {
    renderRow(direct, { [ANN]: '🏖️ En vacances' })

    const emoji = await screen.findByTestId('row-status-emoji')

    expect(emoji.textContent).toBe('🏖️')
    expect(screen.getByText('Ann Lee').compareDocumentPosition(emoji)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING
    )
  })

  it('shows none when the status has no emoji', async () => {
    renderRow(direct, { [ANN]: 'En vacances' })

    await screen.findByText('Ann Lee')

    expect(screen.queryByTestId('row-status-emoji')).toBeNull()
  })

  it('shows none in a group, whatever its members say', async () => {
    renderRow(aRoom({ id: '!g:x', name: 'Team', kind: 'discussion' }), {
      [ANN]: '🏖️ En vacances'
    })

    await screen.findByText('Team')

    expect(screen.queryByTestId('row-status-emoji')).toBeNull()
  })
})
