/** @jest-environment jsdom */
import { fireEvent, screen } from '@testing-library/react'

import { type RoomListEntry } from '@/application/ports/RoomListCache'
import { I18nProvider } from '@/app/i18n'
import { aRoom } from '@/test/builders'
import { stubMediaBrowser } from '@/test/renderInChatApp'
import { renderWithTheme } from '@/test/renderWithTheme'

import { RoomListRow } from './RoomListRow'

/*
 * Need of 2026-11-25 (Clément): the « + » of a space row opens the Create
 * page of that space, where a group, a feed, a space or a broadcast is made
 * in it: it no longer reads « Add subspace » but « Add to <space> ».
 */

jest.mock('./RoomRowMenu', () => ({ RoomRowMenu: () => null }))
jest.mock('./VoiceRooms', () => ({ VoiceParticipants: () => null }))

const space: RoomListEntry = {
  room: aRoom({ id: '!alpha:x', name: 'Alpha', isSpace: true }),
  unread: { unreadCount: 0, mentionCount: 0 },
  lastActivityAt: 1,
  lastMessage: null,
  notificationLevel: 'all'
}

const addSubspace = jest.fn()

function renderSpaceRow(lang: 'en' | 'fr'): void {
  stubMediaBrowser()
  addSubspace.mockClear()
  renderWithTheme(
    <I18nProvider lang={lang}>
      <RoomListRow
        entry={space}
        depth={0}
        isDense={false}
        query=""
        time={undefined}
        clock="24h"
        detail={undefined}
        isSelected={false}
        canAddSubspace
        actions={{
          open: () => undefined,
          select: () => undefined,
          left: () => undefined,
          fold: () => undefined,
          addSubspace
        }}
      />
    </I18nProvider>
  )
}

describe('the « + » of a space row', () => {
  it('is named « Add to Alpha »', () => {
    renderSpaceRow('en')

    expect(screen.getByRole('button', { name: 'Add to Alpha' })).toBeTruthy()
  })

  it('is named « Ajouter dans Alpha » in French', () => {
    renderSpaceRow('fr')

    expect(
      screen.getByRole('button', { name: 'Ajouter dans Alpha' })
    ).toBeTruthy()
  })

  it('no longer speaks of a subspace, in its name or its tooltip', async () => {
    renderSpaceRow('en')
    const plus = screen.getByRole('button', { name: 'Add to Alpha' })

    fireEvent.focus(plus)
    fireEvent.mouseOver(plus)

    expect((await screen.findByRole('tooltip')).textContent).toBe(
      'Add to Alpha'
    )
    expect(screen.queryByText(/subspace/i)).toBeNull()
  })

  it('in French, its tooltip reads « Ajouter dans Alpha »', async () => {
    renderSpaceRow('fr')
    const plus = screen.getByRole('button', { name: 'Ajouter dans Alpha' })

    fireEvent.focus(plus)
    fireEvent.mouseOver(plus)

    expect((await screen.findByRole('tooltip')).textContent).toBe(
      'Ajouter dans Alpha'
    )
    expect(screen.queryByText(/sous-espace/i)).toBeNull()
  })

  it('a press asks for the Create page of that space', () => {
    renderSpaceRow('en')

    fireEvent.click(screen.getByRole('button', { name: 'Add to Alpha' }))

    expect(addSubspace).toHaveBeenCalledWith('!alpha:x')
  })
})
