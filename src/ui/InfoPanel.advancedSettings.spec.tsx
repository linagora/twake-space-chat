/** @jest-environment jsdom */
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'

import { type RoomFlags } from '@/domain/readState'
import en from '@/locales/en.json'
import { aRoom } from '@/test/builders'
import { controlsWithoutOwnId } from '@/test/controlIds'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { renderInChatApp, stubMediaBrowser } from '@/test/renderInChatApp'
import { spaceBelow } from '@/test/spaceBelow'
import { withToasts } from '@/test/withToasts'

import { InfoPanel } from './InfoPanel'
import { LiveUpdates } from './LiveUpdates'

// « Advanced settings » of a room (Clément, 2026-11-20, after Slack): the
// « … » menu of the room info, beside the levels Every message / Mentions only
// / Nothing, opens a dialog for THIS room with two switches:
// - « Follow every thread », « Get notified about every new thread and its
//   replies. »
// - « Badge every new message », « Show a badge on the room for every new
//   message. »
// Saved for the room, changes made elsewhere apply live. The dialog focuses
// its title; a failed save is said in a toast (errors as toasts).

const ROOM = '!info:localhost'
const OTHER = '!other:localhost'

jest.mock('react-router', () => ({
  useNavigate: () => () => undefined,
  useSearchParams: () => [new URLSearchParams(), () => undefined],
  useLocation: () => ({ pathname: '/', search: '', state: null, key: 'k' }),
  useParams: () => ({}),
  useMatch: () => null
}))
// The real English strings: the words of the need
jest.mock('./useI18n', () => ({
  useI18n: () => ({
    t: (key: string, params?: Record<string, string>) => {
      const found = key
        .split('.')
        .reduce<unknown>(
          (node, part) =>
            typeof node === 'object' && node !== null
              ? (node as Record<string, unknown>)[part]
              : undefined,
          en
        )
      return typeof found === 'string'
        ? found.replace(
            /%\{(\w+)\}/g,
            (_, name: string) => params?.[name] ?? ''
          )
        : key
    },
    lang: 'en'
  })
}))

const FOLLOW = 'Follow every thread'
const BADGE = 'Badge every new message'

function setup(): InMemoryChatRepository {
  stubMediaBrowser()
  const repository = new InMemoryChatRepository({
    rooms: [
      aRoom({ id: ROOM, name: 'General' }),
      aRoom({ id: OTHER, name: 'Random' })
    ],
    infos: [
      {
        roomId: ROOM,
        name: 'General',
        avatarUrl: null,
        memberCount: 3,
        description: null,
        shareAlias: null,
        notificationLevel: 'all'
      }
    ],
    messages: { [ROOM]: [] }
  })
  repository.syncState = 'ready'
  renderInChatApp(
    // As the app: the changes of the account reach the screens
    withToasts(
      <>
        <LiveUpdates />
        <InfoPanel roomId={ROOM} onClose={() => undefined} />
      </>
    ),
    repository
  )
  return repository
}

async function openAdvancedSettings(): Promise<HTMLElement> {
  fireEvent.click(await screen.findByTestId('info-more'))
  fireEvent.click(
    await screen.findByRole('menuitem', { name: /Advanced settings/ })
  )
  return screen.findByRole('dialog', { name: 'Advanced settings' })
}

const switchNamed = (name: string): Promise<HTMLElement> =>
  screen.findByRole('switch', { name })

const flagsOf = (
  repository: InMemoryChatRepository,
  roomId = ROOM
): Promise<RoomFlags> => repository.fetchRoomFlags(roomId)

describe('the « … » menu of the room info', () => {
  it('offers « Advanced settings » after the notification levels', async () => {
    setup()

    fireEvent.click(await screen.findByTestId('info-more'))
    const menu = await screen.findByRole('menu')
    // The levels are menuitemradio, the other entries menuitem: in their order
    const items = Array.from(
      menu.querySelectorAll('[role="menuitem"], [role="menuitemradio"]')
    ).map(item => item.textContent)
    const advanced = items.findIndex(text => text.includes('Advanced settings'))

    expect(advanced).toBeGreaterThan(
      items.findIndex(text => text.includes('Nothing'))
    )
  })

  it('gives « Advanced settings » its own test id', async () => {
    setup()

    fireEvent.click(await screen.findByTestId('info-more'))
    await screen.findByRole('menuitem', { name: /Advanced settings/ })

    expect(controlsWithoutOwnId(await screen.findByRole('menu'))).toEqual([])
  })
})

describe('the advanced settings of a room', () => {
  it('open a dialog that focuses its title', async () => {
    setup()

    const dialog = await openAdvancedSettings()

    await waitFor(() => {
      expect(document.activeElement).toBe(
        within(dialog).getByRole('heading', { name: 'Advanced settings' })
      )
    })
  })

  // A real keyboard path: the closing menu hands the focus back to its
  // button, and must not take it from the title of the dialog
  it('keep the focus on the title once the menu, opened from the keyboard, has closed', async () => {
    setup()
    const more = await screen.findByTestId('info-more')
    more.focus()
    // Enter on a focused button is its click
    fireEvent.keyDown(more, { key: 'Enter' })
    fireEvent.click(more)
    const item = await screen.findByRole('menuitem', {
      name: /Advanced settings/
    })
    item.focus()
    fireEvent.keyDown(item, { key: 'Enter' })

    const dialog = await screen.findByRole('dialog', {
      name: 'Advanced settings'
    })
    const heading = within(dialog).getByRole('heading', {
      name: 'Advanced settings'
    })
    await waitFor(() => {
      expect(screen.queryByRole('menu')).toBeNull()
    })
    // Past the end of the transitions of the menu and of the dialog
    await act(async () => {
      await new Promise(resolve => setTimeout(resolve, 500))
    })

    expect(document.activeElement).toBe(heading)
  })

  // Every control is told by its own static test id (D404)
  it('give every control of the dialog its own test id', async () => {
    setup()

    const dialog = await openAdvancedSettings()
    await switchNamed(FOLLOW)

    expect(controlsWithoutOwnId(dialog)).toEqual([])
  })

  it('show the two switches with what each one does', async () => {
    setup()

    await openAdvancedSettings()

    expect(await switchNamed(FOLLOW)).toBeTruthy()
    expect(await switchNamed(BADGE)).toBeTruthy()
    expect(
      screen.getByText('Get notified about every new thread and its replies.')
    ).toBeTruthy()
    expect(
      screen.getByText('Show a badge on the room for every new message.')
    ).toBeTruthy()
  })

  it('start off for a room never set', async () => {
    setup()

    await openAdvancedSettings()

    expect(((await switchNamed(FOLLOW)) as HTMLInputElement).checked).toBe(
      false
    )
    expect(((await switchNamed(BADGE)) as HTMLInputElement).checked).toBe(false)
  })

  it('show what is already set for the room', async () => {
    const repository = setup()
    await repository.saveRoomNotificationPrefs(ROOM, {
      followAllThreads: false,
      suppressRoomMention: false,
      badgeEveryMessage: true,
      desktop: true,
      mobile: true
    })

    await openAdvancedSettings()

    await waitFor(async () => {
      expect(((await switchNamed(BADGE)) as HTMLInputElement).checked).toBe(
        true
      )
    })
    expect(((await switchNamed(FOLLOW)) as HTMLInputElement).checked).toBe(
      false
    )
  })

  it('save « Follow every thread » for this room only', async () => {
    const repository = setup()
    await openAdvancedSettings()

    fireEvent.click(await switchNamed(FOLLOW))

    await waitFor(async () => {
      expect((await flagsOf(repository)).followAllThreads).toBe(true)
    })
    expect((await flagsOf(repository)).badgeEveryMessage ?? false).toBe(false)
    expect((await flagsOf(repository, OTHER)).followAllThreads ?? false).toBe(
      false
    )
  })

  it('save « Badge every new message » without changing the level of the room', async () => {
    const repository = setup()
    await openAdvancedSettings()

    fireEvent.click(await switchNamed(BADGE))

    await waitFor(async () => {
      expect((await flagsOf(repository)).badgeEveryMessage).toBe(true)
    })
    expect((await flagsOf(repository)).notificationLevel).toBe('all')
  })

  it('switch a setting off again', async () => {
    const repository = setup()
    await repository.saveRoomNotificationPrefs(ROOM, {
      followAllThreads: true,
      suppressRoomMention: false,
      badgeEveryMessage: false,
      desktop: true,
      mobile: true
    })
    await openAdvancedSettings()
    await waitFor(async () => {
      expect(((await switchNamed(FOLLOW)) as HTMLInputElement).checked).toBe(
        true
      )
    })

    fireEvent.click(await switchNamed(FOLLOW))

    await waitFor(async () => {
      expect((await flagsOf(repository)).followAllThreads ?? false).toBe(false)
    })
  })

  it('are still set when the dialog is opened again', async () => {
    setup()
    await openAdvancedSettings()
    fireEvent.click(await switchNamed(BADGE))
    await waitFor(async () => {
      expect(((await switchNamed(BADGE)) as HTMLInputElement).checked).toBe(
        true
      )
    })

    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull()
    })
    await openAdvancedSettings()

    await waitFor(async () => {
      expect(((await switchNamed(BADGE)) as HTMLInputElement).checked).toBe(
        true
      )
    })
  })

  it('follow a change made in another tab while the dialog is open', async () => {
    const repository = setup()
    await openAdvancedSettings()
    await switchNamed(FOLLOW)

    await act(async () => {
      await repository.saveRoomNotificationPrefs(ROOM, {
        followAllThreads: true,
        suppressRoomMention: false,
        badgeEveryMessage: false,
        desktop: true,
        mobile: true
      })
    })

    await waitFor(async () => {
      expect(((await switchNamed(FOLLOW)) as HTMLInputElement).checked).toBe(
        true
      )
    })
  })

  it('say a failed save in a toast, and show the switch as it was', async () => {
    const repository = setup()
    repository.failsRoomNotificationPrefs = true
    await openAdvancedSettings()

    fireEvent.click(await switchNamed(FOLLOW))

    expect(await screen.findByRole('alert')).toBeTruthy()
    await waitFor(async () => {
      expect(((await switchNamed(FOLLOW)) as HTMLInputElement).checked).toBe(
        false
      )
    })
  })

  // Need of Clément, 2026-12-02 (screenshot): the last row sat on the bottom
  // edge of the dialog, which has no footer
  it('leaves room under the last switch, down to the edge of the dialog', async () => {
    setup()
    const dialog = await openAdvancedSettings()

    const row = within(dialog)
      .getByTestId('room-badge-every-message')
      .closest('label')
    const paper = dialog.closest<HTMLElement>('.MuiDialog-paper')
    if (!row || !paper) throw new Error('no row or no paper')
    expect(spaceBelow(row, paper)).toBeGreaterThanOrEqual(24)
  })

  it('close with its close button', async () => {
    setup()
    const dialog = await openAdvancedSettings()

    fireEvent.click(within(dialog).getByRole('button', { name: /close|done/i }))

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull()
    })
  })

  it('close with Escape', async () => {
    setup()
    await openAdvancedSettings()

    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull()
    })
  })
})
