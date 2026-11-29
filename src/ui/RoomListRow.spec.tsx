/** @jest-environment jsdom */
import { screen } from '@testing-library/react'

import { type RoomListEntry } from '@/application/ports/RoomListCache'
import { aRoom } from '@/test/builders'
import { stubMediaBrowser } from '@/test/renderInChatApp'
import { renderWithTheme } from '@/test/renderWithTheme'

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
  addTo: () => undefined
}

function renderRow(room: ReturnType<typeof aRoom>, depth = 0): void {
  stubMediaBrowser()
  renderWithTheme(
    <RoomListRow
      entry={entryOf(room)}
      depth={depth}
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

/*
 * Need of 2026-11-28 (Clément, the design of twake-on-matrix#3855): the rooms
 * of a space show « # »; a picture keeps its circle, and so does a direct
 * message.
 *
 * Need of 2026-11-29 (Clément, reverses the rounded squares of D852): the
 * avatar of a space is round like every other avatar, not a rounded square.
 */
describe('RoomListRow, the shape of the avatar', () => {
  /** The avatar of the row: the only MUI avatar it draws. */
  const avatar = (): Element => {
    const found = document.querySelector('.MuiAvatar-root')
    if (!found) throw new Error('no avatar')
    return found
  }
  const isSquare = (): boolean =>
    avatar().classList.contains('MuiAvatar-rounded')

  const isRound = (): boolean =>
    avatar().classList.contains('MuiAvatar-circular')

  it('a space without picture shows a round avatar, like every other row', () => {
    renderRow(aRoom({ id: '!s:x', name: 'Projet', isSpace: true }))

    expect(isSquare()).toBe(false)
    expect(isRound()).toBe(true)
  })

  it('a sub-space without picture shows a round avatar too', () => {
    renderRow(
      aRoom({
        id: '!sub:x',
        name: 'Equipe',
        isSpace: true,
        parentSpaceIds: ['!s:x']
      }),
      1
    )

    expect(isSquare()).toBe(false)
    expect(isRound()).toBe(true)
  })

  it('a room of a space shows « # » in a round avatar, like every other avatar', () => {
    renderRow(
      aRoom({
        id: '!r:x',
        name: 'Dev',
        kind: 'discussion',
        parentSpaceIds: ['!s:x']
      }),
      1
    )

    expect(isSquare()).toBe(false)
    expect(isRound()).toBe(true)
    expect(avatar().textContent).toBe('#')
  })

  it('a space with a picture keeps its circle', () => {
    renderRow(
      aRoom({
        id: '!s:x',
        name: 'Projet',
        isSpace: true,
        avatarUrl: 'mxc://x/pic'
      })
    )

    expect(isSquare()).toBe(false)
  })

  it('a room of a space with a picture keeps its circle', () => {
    renderRow(
      aRoom({
        id: '!r:x',
        name: 'Dev',
        kind: 'discussion',
        parentSpaceIds: ['!s:x'],
        avatarUrl: 'mxc://x/pic'
      }),
      1
    )

    expect(isSquare()).toBe(false)
  })

  it('a direct message outside any space keeps its circle', () => {
    renderRow(direct())

    expect(isSquare()).toBe(false)
    expect(avatar().textContent).not.toBe('#')
  })

  it('a group outside any space keeps its round initials', () => {
    renderRow(aRoom({ id: '!g:x', name: 'Team', kind: 'discussion' }))

    expect(isSquare()).toBe(false)
    expect(isRound()).toBe(true)
    expect(avatar().textContent).not.toBe('#')
  })
})
