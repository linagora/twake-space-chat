/** @jest-environment jsdom */
import { fireEvent, screen } from '@testing-library/react'

import { I18nProvider } from '@/app/i18n'
import { type RoomListEntry } from '@/application/ports/RoomListCache'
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

const addTo = jest.fn()

function renderSpaceRow(lang: 'en' | 'fr'): void {
  stubMediaBrowser()
  addTo.mockClear()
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
        canAddTo
        actions={{
          open: () => undefined,
          select: () => undefined,
          left: () => undefined,
          fold: () => undefined,
          addTo
        }}
      />
    </I18nProvider>
  )
}

/**
 * The tooltip of the « + », once the theme opens it (after a second of
 * hover). jsdom lays nothing out, so Popper marks it reference-hidden and
 * it is out of the accessibility tree: found with `hidden`.
 */
async function tooltipOf(plus: HTMLElement): Promise<string | null> {
  fireEvent.focus(plus)
  fireEvent.mouseOver(plus)
  const tooltip = await screen.findByRole(
    'tooltip',
    { hidden: true },
    { timeout: 3000 }
  )
  return tooltip.textContent
}

describe('the « + » of a space row', () => {
  it('is named « Add to Alpha »', async () => {
    renderSpaceRow('en')

    expect(
      await screen.findByRole('button', { name: 'Add to Alpha' })
    ).toBeTruthy()
  })

  it('is named « Ajouter dans Alpha » in French', async () => {
    renderSpaceRow('fr')

    expect(
      await screen.findByRole('button', { name: 'Ajouter dans Alpha' })
    ).toBeTruthy()
  })

  it('no longer speaks of a subspace, in its name or its tooltip', async () => {
    renderSpaceRow('en')
    const plus = await screen.findByRole('button', { name: 'Add to Alpha' })

    expect(await tooltipOf(plus)).toBe('Add to Alpha')
    expect(screen.queryByText(/subspace/i)).toBeNull()
  })

  it('in French, its tooltip reads « Ajouter dans Alpha »', async () => {
    renderSpaceRow('fr')
    const plus = await screen.findByRole('button', {
      name: 'Ajouter dans Alpha'
    })

    expect(await tooltipOf(plus)).toBe('Ajouter dans Alpha')
    expect(screen.queryByText(/sous-espace/i)).toBeNull()
  })

  it('a press asks for the Create page of that space', async () => {
    renderSpaceRow('en')

    fireEvent.click(await screen.findByRole('button', { name: 'Add to Alpha' }))

    expect(addTo).toHaveBeenCalledWith('!alpha:x')
  })
})
