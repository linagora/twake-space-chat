/** @jest-environment jsdom */
import { screen } from '@testing-library/react'

import { type RoomListEntry } from '@/application/ports/RoomListCache'
import { aRoom } from '@/test/builders'
import { stubMediaBrowser } from '@/test/renderInChatApp'
import { renderWithTheme } from '@/test/renderWithTheme'

import en from '../locales/en.json'
import { RoomListRow } from './RoomListRow'

// The keys, with what they are given: two labels never read the same
jest.mock('./useI18n', () => ({
  useI18n: () => ({
    t: (key: string, params?: object) =>
      params ? `${key} ${JSON.stringify(params)}` : key,
    lang: 'en'
  })
}))
jest.mock('./RoomRowMenu', () => ({ RoomRowMenu: () => null }))
jest.mock('./VoiceRooms', () => ({ VoiceParticipants: () => null }))

const entryOf = (room: ReturnType<typeof aRoom>): RoomListEntry => ({
  room,
  unread: { unreadCount: 0, mentionCount: 0 },
  lastActivityAt: 1,
  lastMessage: null,
  notificationLevel: 'all'
})

const actions = {
  open: () => undefined,
  select: () => undefined,
  left: () => undefined,
  fold: () => undefined,
  addSubspace: () => undefined
}

function renderRow(room: ReturnType<typeof aRoom>): void {
  stubMediaBrowser()
  renderWithTheme(
    <RoomListRow
      entry={entryOf(room)}
      depth={0}
      isDense={false}
      query=""
      time={undefined}
      clock="24h"
      detail={undefined}
      isSelected={false}
      actions={actions}
    />
  )
}

const direct = (overrides = {}): ReturnType<typeof aRoom> =>
  aRoom({
    id: '!dm:x',
    name: 'Ann Lee',
    kind: 'direct',
    directUserId: '@ann:x',
    ...overrides
  })

describe('RoomListRow, a person who is gone (deactivated account)', () => {
  it('shows a ghost in place of the avatar of a direct room whose other person is gone', () => {
    renderRow(direct({ isPeerGone: true, avatarUrl: 'mxc://x/pic' }))

    expect(screen.getByTestId('ghost-avatar')).toBeTruthy()
    // No initials stand for them
    expect(screen.queryByText('AL')).toBeNull()
  })

  it('reads « Discussion with {name} » in place of the bare name', () => {
    renderRow(direct({ isPeerGone: true }))

    expect(
      screen.getByText('rooms.discussionWith {"name":"Ann Lee"}')
    ).toBeTruthy()
    expect(screen.queryByText('Ann Lee')).toBeNull()
  })

  it('has the English words of the title', () => {
    expect(en.rooms.discussionWith).toBe('Discussion with %{name}')
  })

  it('leaves a direct room with someone present as it was', () => {
    renderRow(direct())

    expect(screen.getByText('Ann Lee')).toBeTruthy()
    expect(screen.queryByTestId('ghost-avatar')).toBeNull()
    expect(screen.queryByText(/discussionWith/)).toBeNull()
  })

  it('leaves a group room as it was, whatever its flags', () => {
    renderRow(aRoom({ id: '!g:x', name: 'Team', kind: 'discussion' }))

    expect(screen.getByText('Team')).toBeTruthy()
    expect(screen.queryByTestId('ghost-avatar')).toBeNull()
  })
})
