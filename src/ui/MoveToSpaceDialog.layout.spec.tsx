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

// Pictures are mxc:// URLs: the app turns them into a URL an <img> can load
jest.mock('./useMediaUrl', () => ({
  useMediaUrl: (mxc: string | null) =>
    mxc?.startsWith('mxc://') ? `blob:resolved-${mxc.slice(6)}` : mxc
}))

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

  // Clément's screenshot (2026-11-17): with many Spaces the list was cut. The
  // list scrolls inside the dialog, title and close stay in view. jsdom does
  // not lay out, so this reads the CSS that makes it so: one scroll zone,
  // below the title, with a height cap.
  describe('with many Spaces', () => {
    async function openCrowded(
      spaces = Array.from({ length: 40 }, (_, i) =>
        aRoom({
          id: `!s${String(i)}`,
          name: `Space ${String(i)}`,
          isSpace: true
        })
      )
    ): Promise<HTMLElement> {
      window.matchMedia = ((query: string) => ({
        matches: false,
        media: query,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
        addListener: () => undefined,
        removeListener: () => undefined
      })) as never
      const repository = new InMemoryChatRepository({
        rooms: [...spaces, aRoom({ id: ROOM, name: 'Dev' })],
        messages: {}
      })
      const management = new InMemoryRoomManagement()
      management.permissions.set(ROOM, {
        ...NO_PERMISSIONS,
        canEditSettings: true
      })
      for (const space of spaces) management.permissions.set(space.id, canAdd)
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
      // 41 rows under a loaded CI runner take more than the 1 s default
      // (CI run 46196887076): wait longer, the need is unchanged.
      const slow = { timeout: 10_000 }
      fireEvent.click(
        await screen.findByRole('button', { name: 'Move to a Space' }, slow)
      )
      return screen.findByRole('dialog', { name: 'Move to a Space' }, slow)
    }

    function scrollZones(dialog: HTMLElement): HTMLElement[] {
      const zones: HTMLElement[] = []
      let el = within(dialog).getByRole('tree').parentElement
      while (el && el !== document.body) {
        if (/auto|scroll/.test(getComputedStyle(el).overflowY)) zones.push(el)
        el = el.parentElement
      }
      return zones
    }

    it('lists all 40 Spaces and keeps « No space » in the list', async () => {
      const dialog = await openCrowded()

      expect(within(dialog).getAllByRole('treeitem')).toHaveLength(41)
      expect(
        within(dialog).getByRole('treeitem', { name: /No space/ })
      ).toBeTruthy()
    })

    it('scrolls the list in one zone with a height cap, apart from the title', async () => {
      const dialog = await openCrowded()

      const zones = scrollZones(dialog)
      expect(zones).toHaveLength(1)
      const [zone] = zones
      if (!zone) throw new Error('no scroll zone')
      expect(getComputedStyle(zone).maxHeight).toMatch(/\S/)
      expect(getComputedStyle(zone).maxHeight).not.toBe('none')
      expect(
        zone.contains(
          within(dialog).getByRole('heading', { name: 'Move to a Space' })
        )
      ).toBe(false)
      expect(
        zone.contains(within(dialog).getByRole('button', { name: 'Close' }))
      ).toBe(false)
    })

    it('still moves the focus from row to row with the arrow keys', async () => {
      const dialog = await openCrowded()

      const rows = within(dialog).getAllByRole('treeitem')
      expect(rows.filter(r => r.tabIndex === 0)).toHaveLength(1)
      const first = rows.find(r => r.tabIndex === 0)
      if (!first) throw new Error('no tab stop')
      first.focus()
      fireEvent.keyDown(first, { key: 'ArrowUp' })
      expect(document.activeElement).toBe(rows[rows.indexOf(first) - 1])
    })

    it('shows the picture of a Space as a loadable image, never the raw mxc URL', async () => {
      const dialog = await openCrowded([
        aRoom({
          id: '!p',
          name: 'Pic Space',
          isSpace: true,
          avatarUrl: 'mxc://localhost/pic'
        }),
        aRoom({ id: '!n', name: 'Plain Space', isSpace: true, avatarUrl: null })
      ])

      const pic = within(dialog).getByRole('treeitem', { name: /Pic Space/ })
      const src = pic.querySelector('img')?.getAttribute('src')
      expect(src).toBeTruthy()
      expect(src).not.toMatch(/^mxc:/)
      for (const img of dialog.querySelectorAll('img'))
        expect(img.getAttribute('src')).not.toMatch(/^mxc:/)
    })

    it('keeps the initials of a Space without picture and no avatar on « No space »', async () => {
      const dialog = await openCrowded([
        aRoom({
          id: '!p',
          name: 'Pic Space',
          isSpace: true,
          avatarUrl: 'mxc://localhost/pic'
        }),
        aRoom({ id: '!n', name: 'Plain Space', isSpace: true, avatarUrl: null })
      ])

      const plain = within(dialog).getByRole('treeitem', {
        name: /Plain Space/
      })
      expect(plain.querySelector('img')).toBeNull()
      expect(within(plain).getByText('PS')).toBeTruthy()
      const none = within(dialog).getByRole('treeitem', { name: /No space/ })
      expect(none.querySelector('img')).toBeNull()
      expect(within(none).queryByText(/^[A-Z]{2}$/)).toBeNull()
    })

    // The top has room under the title bar; the last row must not touch the
    // bottom edge of the dialog: the same room under the list.
    it('leaves as much room under the list as above it', async () => {
      const dialog = await openCrowded()

      const [zone] = scrollZones(dialog)
      if (!zone) throw new Error('no scroll zone')
      const tree = within(dialog).getByRole('tree')
      const px = (v: string): number => Number.parseFloat(v) || 0
      const gap = (el: HTMLElement, side: 'Top' | 'Bottom'): number => {
        const c = getComputedStyle(el)
        return px(c[`padding${side}`]) + px(c[`margin${side}`])
      }
      // from the zone to the tree, summed along the chain
      const room = (side: 'Top' | 'Bottom'): number => {
        let total = 0
        for (let el: HTMLElement | null = tree; el; el = el.parentElement) {
          total += gap(el, side)
          if (el === zone) break
        }
        return total
      }
      expect(room('Bottom')).toBeGreaterThan(0)
      expect(room('Bottom')).toBeGreaterThanOrEqual(room('Top'))
    })
  })
})
