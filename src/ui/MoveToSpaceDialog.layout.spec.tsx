/** @jest-environment jsdom */
import { fireEvent, screen, within } from '@testing-library/react'

import { I18nProvider } from '@/app/i18n'
import { NO_PERMISSIONS } from '@/domain/roomManagement'
import { aRoom } from '@/test/builders'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { renderInChatApp } from '@/test/renderInChatApp'
import { withToasts } from '@/test/withToasts'

import { RoomEditPanel } from './RoomEditPanel'

// Dialog « Move to a Space » (Clément's screenshot, 2026-11-15): the rows show
// the logo of each space, the title bar sits above the divider, the divider
// crosses no text.

jest.mock('react-router', () => ({
  useNavigate: () => () => undefined,
  useSearchParams: () => [new URLSearchParams(), () => undefined],
  useLocation: () => ({ pathname: '/', search: '', state: null })
}))

const ROOM = '!room:localhost'
const canAdd = { ...NO_PERMISSIONS, canAddChildren: true }

async function openDialog(): Promise<HTMLElement> {
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined
  })) as never
  const repository = new InMemoryChatRepository({
    rooms: [
      aRoom({
        id: '!a',
        name: 'Alpha Team',
        isSpace: true,
        avatarUrl: 'blob:alpha-logo'
      }),
      aRoom({ id: '!b', name: 'Beta Crew', isSpace: true, avatarUrl: null }),
      aRoom({ id: ROOM, name: 'Dev', parentSpaceIds: ['!b'] })
    ],
    messages: {}
  })
  const management = new InMemoryRoomManagement()
  management.permissions.set(ROOM, { ...NO_PERMISSIONS, canEditSettings: true })
  management.permissions.set('!a', canAdd)
  management.permissions.set('!b', canAdd)
  renderInChatApp(
    <I18nProvider lang="en">
      {withToasts(
        <RoomEditPanel
          info={{
            roomId: ROOM,
            name: 'Dev',
            avatarUrl: null,
            memberCount: 2,
            description: null,
            shareAlias: null,
            notificationLevel: 'all'
          }}
          isDirect={false}
          isSpace={false}
          isEncrypted={false}
          titleKind="group"
          isOpenToAll={false}
          onClose={() => undefined}
        />
      )}
    </I18nProvider>,
    repository,
    management
  )
  fireEvent.click(
    await screen.findByRole('button', { name: 'Move to a Space' })
  )
  return screen.findByRole('dialog', { name: 'Move to a Space' })
}

describe('Move to a Space dialog: look', () => {
  it('shows the logo of a space in its row, the initials where it has none', async () => {
    const dialog = await openDialog()

    const alpha = within(dialog).getByRole('treeitem', { name: /Alpha Team/ })
    expect(alpha.querySelector('img')?.getAttribute('src')).toBe(
      'blob:alpha-logo'
    )
    const beta = within(dialog).getByRole('treeitem', { name: /Beta Crew/ })
    expect(beta.querySelector('img')).toBeNull()
    expect(within(beta).getByText('BC')).toBeTruthy()
  })

  it('has its title and its close button in one bar above the tree', async () => {
    const dialog = await openDialog()

    const title = within(dialog).getByRole('heading', {
      name: 'Move to a Space'
    })
    const close = within(dialog).getByRole('button', { name: 'Close' })
    const tree = within(dialog).getByRole('tree')
    const bar = title.parentElement?.parentElement
    if (!bar) throw new Error('title bar not found')
    expect(bar.contains(close)).toBe(true)
    expect(bar.contains(tree)).toBe(false)
    expect(
      bar.compareDocumentPosition(tree) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy()
  })

  // A negative bottom margin on the bar drags the content, and the divider
  // that is its top border, up over the title.
  it('leaves the divider below the title, with no negative margin between', async () => {
    const dialog = await openDialog()

    const title = within(dialog).getByRole('heading', {
      name: 'Move to a Space'
    })
    const bar = title.parentElement?.parentElement
    if (!bar) throw new Error('title bar not found')
    // jsdom keeps theme spacing as calc(-1 * var(...)): read the sign
    expect(getComputedStyle(bar).marginBottom).not.toMatch(/^(calc\(\s*)?-/)
  })
})
