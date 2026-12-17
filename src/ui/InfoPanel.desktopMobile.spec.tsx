/** @jest-environment jsdom */
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'

import { type RoomFlags } from '@/domain/readState'
import en from '@/locales/en.json'
import { aRoom } from '@/test/builders'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { renderInChatApp, stubMediaBrowser } from '@/test/renderInChatApp'
import { withToasts } from '@/test/withToasts'

import { InfoPanel } from './InfoPanel'
import { LiveUpdates } from './LiveUpdates'

// « Advanced settings » of a room, lot D (Clément, 2026-11-20, after Slack):
// two more switches above the two existing ones, both ON by default:
// 1. « Desktop notifications », « You'll see a banner when new messages come
//    in. » Off: the web app shows no notification and plays no sound for
//    this room.
// 2. « Mobile notifications », « Your phone gets notifications about new messages. »
//    Off: the server pushes nothing for this room. The switch reads the
//    push rule of the server: another device's change shows live.
// Order: Desktop, Mobile, Follow every thread, Badge every new message. Each
// switch saves alone. Errors: toast, switch back.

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

const DESKTOP = 'Desktop notifications'
const MOBILE = 'Mobile notifications'
const FOLLOW = 'Follow every thread'
const BADGE = 'Badge every new message'
// The apostrophe may be typographic in the strings
const DESKTOP_HELP = /^You.ll see a banner when new messages come in\.$/
const MOBILE_HELP = /^Your phone gets notifications about new messages\.$/

const ALL_ON = {
  followAllThreads: false,
  suppressRoomMention: false,
  badgeEveryMessage: false,
  desktop: true,
  mobile: true
}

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

const switchNamed = async (name: string): Promise<HTMLInputElement> =>
  await screen.findByRole<HTMLInputElement>('switch', { name })

const flagsOf = (
  repository: InMemoryChatRepository,
  roomId = ROOM
): Promise<RoomFlags> => repository.fetchRoomFlags(roomId)

/** The switch reads `checked`, once the query has settled. */
const expectChecked = async (name: string, checked: boolean): Promise<void> => {
  await waitFor(async () => {
    expect((await switchNamed(name)).checked).toBe(checked)
  })
}

describe('the advanced settings of a room, Desktop and Mobile', () => {
  it('show five switches, in the order Suppress @room, Desktop, Mobile, Follow every thread, Badge every new message', async () => {
    setup()

    const dialog = await openAdvancedSettings()
    await switchNamed(DESKTOP)
    const switches = within(dialog).getAllByRole('switch')

    expect(switches).toHaveLength(5)
    expect(switches).toEqual([
      within(dialog).getByRole('switch', { name: 'Suppress @room' }),
      within(dialog).getByRole('switch', { name: DESKTOP }),
      within(dialog).getByRole('switch', { name: MOBILE }),
      within(dialog).getByRole('switch', { name: FOLLOW }),
      within(dialog).getByRole('switch', { name: BADGE })
    ])
  })

  it('describe each new switch by what it does', async () => {
    setup()

    await openAdvancedSettings()

    expect(
      await screen.findByRole('switch', {
        name: DESKTOP,
        description: DESKTOP_HELP
      })
    ).toBeTruthy()
    expect(
      await screen.findByRole('switch', {
        name: MOBILE,
        description: MOBILE_HELP
      })
    ).toBeTruthy()
  })

  it('start with Desktop and Mobile on for a room never set', async () => {
    setup()

    await openAdvancedSettings()

    await expectChecked(DESKTOP, true)
    await expectChecked(MOBILE, true)
  })

  it('show Desktop and Mobile off when already set for the room', async () => {
    const repository = setup()
    await repository.saveRoomNotificationPrefs(ROOM, {
      ...ALL_ON,
      desktop: false,
      mobile: false
    })

    await openAdvancedSettings()

    await expectChecked(DESKTOP, false)
    await expectChecked(MOBILE, false)
  })

  it('save Desktop off for this room only, the other switches as they were', async () => {
    const repository = setup()
    await openAdvancedSettings()
    await expectChecked(DESKTOP, true)

    fireEvent.click(await switchNamed(DESKTOP))

    await waitFor(async () => {
      expect(await flagsOf(repository)).toMatchObject({ desktop: false })
    })
    const flags = await flagsOf(repository)
    expect(flags.mobile ?? true).toBe(true)
    expect(flags.followAllThreads ?? false).toBe(false)
    expect(flags.badgeEveryMessage ?? false).toBe(false)
    expect((await flagsOf(repository, OTHER)).desktop ?? true).toBe(true)
    await expectChecked(DESKTOP, false)
  })

  it('save Mobile off without changing the level of the room', async () => {
    const repository = setup()
    await openAdvancedSettings()
    await expectChecked(MOBILE, true)

    fireEvent.click(await switchNamed(MOBILE))

    await waitFor(async () => {
      expect(await flagsOf(repository)).toMatchObject({ mobile: false })
    })
    const flags = await flagsOf(repository)
    expect(flags.desktop ?? true).toBe(true)
    expect(flags.notificationLevel).toBe('all')
    expect((await flagsOf(repository, OTHER)).mobile ?? true).toBe(true)
    await expectChecked(MOBILE, false)
  })

  it('keep Desktop off when Mobile is turned off next', async () => {
    const repository = setup()
    await openAdvancedSettings()
    await expectChecked(DESKTOP, true)
    fireEvent.click(await switchNamed(DESKTOP))
    await expectChecked(DESKTOP, false)

    fireEvent.click(await switchNamed(MOBILE))

    await waitFor(async () => {
      expect(await flagsOf(repository)).toMatchObject({
        desktop: false,
        mobile: false
      })
    })
  })

  it('turn Desktop and Mobile back on', async () => {
    const repository = setup()
    await repository.saveRoomNotificationPrefs(ROOM, {
      ...ALL_ON,
      desktop: false,
      mobile: false
    })
    await openAdvancedSettings()
    await expectChecked(DESKTOP, false)
    await expectChecked(MOBILE, false)

    fireEvent.click(await switchNamed(DESKTOP))
    await expectChecked(DESKTOP, true)
    fireEvent.click(await switchNamed(MOBILE))

    await waitFor(async () => {
      const flags = await flagsOf(repository)
      expect(flags.desktop ?? true).toBe(true)
      expect(flags.mobile ?? true).toBe(true)
    })
    await expectChecked(MOBILE, true)
  })

  it('keep Desktop and Mobile when « Follow every thread » changes', async () => {
    const repository = setup()
    await repository.saveRoomNotificationPrefs(ROOM, {
      ...ALL_ON,
      desktop: false,
      mobile: false
    })
    await openAdvancedSettings()
    await expectChecked(DESKTOP, false)

    fireEvent.click(await switchNamed(FOLLOW))

    await waitFor(async () => {
      expect(await flagsOf(repository)).toMatchObject({
        followAllThreads: true,
        desktop: false,
        mobile: false
      })
    })
  })

  it('follow Mobile turned off on another device while the dialog is open', async () => {
    const repository = setup()
    await openAdvancedSettings()
    await expectChecked(MOBILE, true)

    act(() => {
      repository.changeMobilePushElsewhere(ROOM, false)
    })

    await expectChecked(MOBILE, false)
  })

  it('follow Desktop turned off in another tab while the dialog is open', async () => {
    const repository = setup()
    await openAdvancedSettings()
    await expectChecked(DESKTOP, true)

    await act(async () => {
      await repository.saveRoomNotificationPrefs(ROOM, {
        ...ALL_ON,
        desktop: false
      })
    })

    await expectChecked(DESKTOP, false)
  })

  it('say a failed Desktop save in a toast, and show Desktop on again', async () => {
    const repository = setup()
    repository.failsRoomNotificationPrefs = true
    await openAdvancedSettings()
    await expectChecked(DESKTOP, true)

    fireEvent.click(await switchNamed(DESKTOP))

    expect(await screen.findByRole('alert')).toBeTruthy()
    await expectChecked(DESKTOP, true)
  })

  it('say a refused Mobile save in a toast, show Mobile on again, and keep Desktop as saved', async () => {
    const repository = setup()
    await openAdvancedSettings()
    await expectChecked(DESKTOP, true)
    fireEvent.click(await switchNamed(DESKTOP))
    await waitFor(async () => {
      expect(await flagsOf(repository)).toMatchObject({ desktop: false })
    })
    repository.failsMobilePush = true

    fireEvent.click(await switchNamed(MOBILE))

    expect(await screen.findByRole('alert')).toBeTruthy()
    await expectChecked(MOBILE, true)
    await expectChecked(DESKTOP, false)
    expect((await flagsOf(repository)).mobile ?? true).toBe(true)
  })
})
