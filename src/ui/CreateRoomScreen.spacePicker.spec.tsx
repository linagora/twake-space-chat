/** @jest-environment jsdom */
import { fireEvent, screen, waitFor, within } from '@testing-library/react'

import { I18nProvider } from '@/app/i18n'
import { NO_PERMISSIONS } from '@/domain/roomManagement'
import { aRoom } from '@/test/builders'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { renderInChatApp } from '@/test/renderInChatApp'

import { CreateRoomView } from './CreateRoomScreen'

// The « In the space » picker of the form looks like the « Move to a Space »
// dialog: the logo of each space or its initials, « No space » without logo
// but with the room of one, so that the names line up (Clément, 2026-11-16).

jest.mock('./AppFrame', () => ({ FramedShell: () => null }))
jest.mock('./RoomList', () => ({ RoomList: () => null }))
jest.mock('./SecurityBanner', () => ({ SecurityBanner: () => null }))

let mockSearch = ''
jest.mock('react-router', () => ({
  useNavigate: () => () => undefined,
  useLocation: () => ({ pathname: '/new/page', key: 'default' }),
  useSearchParams: () => [new URLSearchParams(mockSearch)],
  useParams: () => ({})
}))

const ALPHA = '!alpha:localhost'
const BETA = '!beta:localhost'
const LOGO = 'https://localhost/logo-alpha.png'

function render(search = ''): InMemoryRoomManagement {
  mockSearch = search
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined
  })) as never
  const management = new InMemoryRoomManagement()
  for (const id of [ALPHA, BETA]) {
    management.permissions.set(id, { ...NO_PERMISSIONS, canAddChildren: true })
  }
  renderInChatApp(
    <I18nProvider lang="en">
      <CreateRoomView kind="page" />
    </I18nProvider>,
    new InMemoryChatRepository({
      rooms: [
        aRoom({ id: ALPHA, name: 'Alpha', isSpace: true, avatarUrl: LOGO }),
        aRoom({ id: BETA, name: 'Beta Gamma', isSpace: true })
      ],
      messages: {}
    }),
    management
  )
  return management
}

async function openPicker(): Promise<HTMLElement> {
  fireEvent.mouseDown(await screen.findByTestId('create-parent-select'))
  const list = await screen.findByRole('listbox')
  // the spaces come after the first render
  await within(list).findByRole('option', { name: /Alpha/ })
  return list
}

function widthOf(element: Element | null): string {
  if (!element) throw new Error('no element to measure')
  return getComputedStyle(element).width
}

const row = (list: HTMLElement, name: RegExp | string): HTMLElement =>
  within(list).getByRole('option', { name })

describe('the « In the space » picker of the creation form', () => {
  it('shows the logo of a space that has one', async () => {
    render()

    const list = await openPicker()

    expect(row(list, /Alpha/).querySelector('img')?.getAttribute('src')).toBe(
      LOGO
    )
  })

  it('shows the initials of a space with no logo', async () => {
    render()

    const list = await openPicker()

    const beta = row(list, /Beta Gamma/)
    expect(beta.querySelector('img')).toBeNull()
    expect(beta.textContent).toContain('BG')
  })

  it('no longer draws the generic space cube on a row', async () => {
    render()

    const list = await openPicker()

    expect(row(list, /Alpha/).querySelector('svg')).toBeNull()
    expect(row(list, /Beta Gamma/).querySelector('svg')).toBeNull()
  })

  it('names the empty choice « No space », not « None »', async () => {
    render()

    const list = await openPicker()

    expect(row(list, 'No space')).toBeTruthy()
    expect(within(list).queryByRole('option', { name: 'None' })).toBeNull()
  })

  it('gives « No space » no logo but the room of one, to align the names', async () => {
    render()

    const list = await openPicker()

    const none = within(list).getByTestId('create-parent-none')
    expect(none.querySelector('img')).toBeNull()
    expect(none.querySelector('svg')).toBeNull()
    const spacer = none.querySelector('[aria-hidden="true"]')
    expect(spacer).not.toBeNull()
    expect(widthOf(spacer)).toBe(widthOf(row(list, /Alpha/).firstElementChild))
  })

  it('reads « No space » in the closed field while none is chosen', async () => {
    render()

    const field = await screen.findByTestId('create-parent-select')

    expect(field.textContent).toContain('No space')
  })

  it('reads the name of the space in the closed field once chosen', async () => {
    render()
    const list = await openPicker()

    fireEvent.click(row(list, /Alpha/))

    await waitFor(() => {
      expect(screen.getByTestId('create-parent-select').textContent).toContain(
        'Alpha'
      )
    })
  })

  it('sends the space chosen with the room', async () => {
    const management = render()
    fireEvent.change(screen.getByTestId('create-name'), {
      target: { value: 'Club' }
    })
    const list = await openPicker()
    fireEvent.click(within(list).getByRole('option', { name: /Beta Gamma/ }))

    fireEvent.click(screen.getByTestId('create-submit'))

    await waitFor(() => {
      expect(management.created).toHaveLength(1)
    })
    expect(management.created[0]).toMatchObject({ parentSpaceId: BETA })
  })

  it('sends no space when « No space » is chosen again', async () => {
    const management = render()
    fireEvent.change(screen.getByTestId('create-name'), {
      target: { value: 'Club' }
    })
    let list = await openPicker()
    fireEvent.click(within(list).getByRole('option', { name: /Alpha/ }))
    await waitFor(() => {
      expect(screen.queryByRole('listbox')).toBeNull()
    })
    list = await openPicker()
    fireEvent.click(row(list, 'No space'))

    fireEvent.click(screen.getByTestId('create-submit'))

    await waitFor(() => {
      expect(management.created).toHaveLength(1)
    })
    expect(management.created[0]?.parentSpaceId).toBeNull()
  })

  it('preselects the space of ?parent=', async () => {
    render(`parent=${encodeURIComponent(BETA)}`)

    await waitFor(() => {
      expect(screen.getByTestId('create-parent-select').textContent).toContain(
        'Beta Gamma'
      )
    })
  })
})
