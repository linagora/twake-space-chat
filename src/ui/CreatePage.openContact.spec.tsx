/** @jest-environment jsdom */
import { act, fireEvent, screen } from '@testing-library/react'

import { I18nProvider } from '@/app/i18n'
import { type RoomManagementError } from '@/application/ports/RoomManagement'
import { type Contact } from '@/domain/contact'
import { type CreateRoomResult } from '@/domain/roomManagement'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryDirectory } from '@/test/fakes/InMemoryDirectory'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { renderInChatApp, stubMediaBrowser } from '@/test/renderInChatApp'

import { CreatePage } from './CreatePage'

/*
 * Need (AGENTS.md « Create », D187, D365): the Create page opened by the pen
 * of the list lists the contacts A to Z, each opening its direct room. When
 * it cannot be opened the user is told why, under the header: an account
 * nobody holds says which id to check (nothing can be deleted there), a server
 * that does not answer says to check the id or try later, any other failure
 * says the conversation could not be opened. While one opens, that row alone
 * waits: a server that never answers must not hold the whole list.
 */

const mockNavigate = jest.fn()
jest.mock('./AppFrame', () => ({
  useOwnProfile: () => ({ name: 'Me', mxcUrl: null })
}))

jest.mock('react-router', () => ({
  useNavigate: () => mockNavigate,
  useLocation: () => ({ pathname: '/new', search: '', state: null, key: 'k' }),
  useSearchParams: () => [new URLSearchParams(), () => undefined],
  useParams: () => ({}),
  useMatch: () => null
}))

function aContact(userId: string, displayName: string): Contact {
  return {
    userId,
    displayName,
    firstName: null,
    lastName: null,
    emails: [],
    phones: [],
    avatarUrl: null
  }
}

const VEXMIRA = aContact('@vexmira:localhost', 'Vexmira Quill')
const ORLANDE = aContact('@orlande:localhost', 'Orlande Brisk')

/** A server that never answers the direct room it is asked for. */
class SilentRoomManagement extends InMemoryRoomManagement {
  override saveDirectRoom(): Promise<CreateRoomResult<RoomManagementError>> {
    return new Promise(() => undefined)
  }
}

async function renderPage(
  roomManagement = new InMemoryRoomManagement()
): Promise<void> {
  mockNavigate.mockClear()
  stubMediaBrowser()
  renderInChatApp(
    <I18nProvider lang="en">
      <CreatePage />
    </I18nProvider>,
    new InMemoryChatRepository({ rooms: [], messages: {} }),
    roomManagement,
    {},
    { directory: new InMemoryDirectory({ contacts: [VEXMIRA, ORLANDE] }) }
  )
  // Every read of the fakes answered: what is not on screen by then never is
  for (let tick = 0; tick < 6; tick += 1) {
    await act(() => new Promise(resolve => setTimeout(resolve, 0)))
  }
}

const rowOf = (name: string): Promise<HTMLElement> =>
  screen.findByRole('button', { name: new RegExp(name) })

describe('the Create page opened by the pen, a contact pressed', () => {
  it('opens the direct conversation with that person', async () => {
    await renderPage()

    fireEvent.click(await rowOf('Vexmira Quill'))

    await act(() => new Promise(resolve => setTimeout(resolve, 0)))
    expect(mockNavigate).toHaveBeenCalledWith(
      `/rooms/${encodeURIComponent('!dm-@vexmira:localhost')}`,
      { replace: true }
    )
  })

  it('says the server of the person does not answer, when it cannot be reached', async () => {
    const roomManagement = new InMemoryRoomManagement()
    roomManagement.unreachableUsers.add(VEXMIRA.userId)
    await renderPage(roomManagement)

    fireEvent.click(await rowOf('Vexmira Quill'))

    expect((await screen.findByRole('alert')).textContent).toBe(
      'Couldn’t reach this person’s server. Check their Matrix ID or try again later.'
    )
    expect(mockNavigate).not.toHaveBeenCalled()
  })

  it('says no account answers to that id, and proposes no deletion, when nobody holds it', async () => {
    const roomManagement = new InMemoryRoomManagement()
    roomManagement.unknownUsers.add(VEXMIRA.userId)
    await renderPage(roomManagement)

    fireEvent.click(await rowOf('Vexmira Quill'))

    expect((await screen.findByRole('alert')).textContent).toBe(
      'No account found for @vexmira:localhost. Check the Matrix ID.'
    )
    expect(mockNavigate).not.toHaveBeenCalled()
  })

  it('says the conversation could not be opened, on any other failure', async () => {
    const roomManagement = new InMemoryRoomManagement()
    roomManagement.failWith('request_failed')
    await renderPage(roomManagement)

    fireEvent.click(await rowOf('Vexmira Quill'))

    expect((await screen.findByRole('alert')).textContent).toBe(
      'The conversation could not be opened.'
    )
    expect(mockNavigate).not.toHaveBeenCalled()
  })

  it('shows no error before anything failed', async () => {
    await renderPage()
    await rowOf('Vexmira Quill')

    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('while it opens, that row alone waits: the others stay pressable', async () => {
    await renderPage(new SilentRoomManagement())

    fireEvent.click(await rowOf('Vexmira Quill'))
    await act(() => new Promise(resolve => setTimeout(resolve, 0)))

    expect((await rowOf('Vexmira Quill')).getAttribute('aria-disabled')).toBe(
      'true'
    )
    expect(
      (await rowOf('Orlande Brisk')).getAttribute('aria-disabled')
    ).not.toBe('true')
  })
})
