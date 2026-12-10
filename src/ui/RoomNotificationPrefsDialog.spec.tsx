/** @jest-environment jsdom */
import { fireEvent, screen, waitFor, within } from '@testing-library/react'

import { type RoomFlags } from '@/domain/readState'
import en from '@/locales/en.json'
import { aRoom } from '@/test/builders'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { renderInChatApp, stubMediaBrowser } from '@/test/renderInChatApp'
import { withToasts } from '@/test/withToasts'

import { InfoPanel } from './InfoPanel'
import { LiveUpdates } from './LiveUpdates'

// « Advanced settings » of a room, after Discord's « Notification Settings »
// of a server (Clément, 2026-12-10). At the top of the dialog:
// 1. A radio group of the level of the room: « All messages », « Only
//    @mentions », « Nothing ». The current level is checked; a click saves it.
// 2. A select of the length of the mute, shown only when the level is not « All
//    messages »: « For 15 minutes », « For 1 hour », « For 3 hours », « For 8
//    hours », « For 24 hours », « Until I turn it back on » (the default). A
//    timed choice saves its end (now + the length); the last one drops it.
//    Choosing « All messages » drops the end.
// 3. A switch « Suppress @room », off by default (a push rule of the server,
//    which turns an @room of the room into an ordinary message).
// The four switches of D770 stay, below. A refusal is said in a toast and the
// control goes back to what is saved.

const ROOM = '!info:localhost'
const OTHER = '!other:localhost'
const HOUR = 3_600_000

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

const ALL = 'All messages'
const MENTIONS = 'Only @mentions'
const NOTHING = 'Nothing'
const MUTE_LENGTH = 'Mute duration'
const SUPPRESS = 'Suppress @room'
const UNTIL_BACK_ON = 'Until I turn it back on'
const LENGTHS: readonly (readonly [string, number])[] = [
  ['For 15 minutes', 15 * 60_000],
  ['For 1 hour', HOUR],
  ['For 3 hours', 3 * HOUR],
  ['For 8 hours', 8 * HOUR],
  ['For 24 hours', 24 * HOUR]
]

const ALL_OFF = {
  followAllThreads: false,
  badgeEveryMessage: false,
  desktop: true,
  mobile: true,
  suppressRoomMention: false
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

const radioNamed = async (name: string): Promise<HTMLInputElement> =>
  await screen.findByRole<HTMLInputElement>('radio', { name })

const switchNamed = async (name: string): Promise<HTMLInputElement> =>
  await screen.findByRole<HTMLInputElement>('switch', { name })

const flagsOf = (repository: InMemoryChatRepository): Promise<RoomFlags> =>
  repository.fetchRoomFlags(ROOM)

/** Picks an option of the select of the length, native or drawn. */
async function pickLength(option: string): Promise<void> {
  const select = await screen.findByRole('combobox', { name: MUTE_LENGTH })
  if (select instanceof HTMLSelectElement) {
    const chosen = within(select).getByRole('option', { name: option })
    fireEvent.change(select, {
      target: { value: (chosen as HTMLOptionElement).value }
    })
    return
  }
  fireEvent.mouseDown(select)
  fireEvent.click(
    await within(await screen.findByRole('listbox')).findByRole('option', {
      name: option
    })
  )
}

/** The text the select of the length shows now. */
async function shownLength(): Promise<string> {
  const select = await screen.findByRole('combobox', { name: MUTE_LENGTH })
  if (select instanceof HTMLSelectElement) {
    return select.selectedOptions[0]?.textContent ?? ''
  }
  return select.textContent
}

const expectLevel = async (name: string): Promise<void> => {
  await waitFor(async () => {
    expect((await radioNamed(name)).checked).toBe(true)
  })
}

describe('the level of the room, in its advanced settings', () => {
  it('offers « All messages », « Only @mentions » and « Nothing » as one radio group', async () => {
    setup()

    const dialog = await openAdvancedSettings()
    const group = await within(dialog).findByRole('radiogroup')

    expect(
      within(group)
        .getAllByRole('radio')
        .map(radio => radio.closest('label')?.textContent)
    ).toEqual([ALL, MENTIONS, NOTHING])
  })

  it('shows the group above the switches', async () => {
    setup()

    const dialog = await openAdvancedSettings()
    const group = await within(dialog).findByRole('radiogroup')
    const [first] = within(dialog).getAllByRole('switch')
    if (first === undefined) throw new Error('no switch')

    expect(
      group.compareDocumentPosition(first) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy()
  })

  it('checks « All messages » for a room never set', async () => {
    setup()

    await openAdvancedSettings()

    await expectLevel(ALL)
  })

  it('checks the level the room has', async () => {
    const repository = setup()
    await repository.saveNotificationLevel(ROOM, 'none')

    await openAdvancedSettings()

    await expectLevel(NOTHING)
  })

  it('saves « Only @mentions » at a click, for this room only', async () => {
    const repository = setup()
    await openAdvancedSettings()
    await expectLevel(ALL)

    fireEvent.click(await radioNamed(MENTIONS))

    await waitFor(async () => {
      expect((await flagsOf(repository)).notificationLevel).toBe('mentions')
    })
    expect((await repository.fetchRoomFlags(OTHER)).notificationLevel).toBe(
      'all'
    )
    await expectLevel(MENTIONS)
  })

  it('saves « Nothing » at a click', async () => {
    const repository = setup()
    await openAdvancedSettings()

    fireEvent.click(await radioNamed(NOTHING))

    await waitFor(async () => {
      expect((await flagsOf(repository)).notificationLevel).toBe('none')
    })
  })

  it('goes back to « All messages » at a click', async () => {
    const repository = setup()
    await repository.saveNotificationLevel(ROOM, 'mentions')
    await openAdvancedSettings()
    await expectLevel(MENTIONS)

    fireEvent.click(await radioNamed(ALL))

    await waitFor(async () => {
      expect((await flagsOf(repository)).notificationLevel).toBe('all')
    })
  })

  it('follows a level changed on another device while the dialog is open', async () => {
    const repository = setup()
    await openAdvancedSettings()
    await expectLevel(ALL)

    await repository.saveNotificationLevel(ROOM, 'mentions')

    await expectLevel(MENTIONS)
  })

  it('takes the keyboard as one group of radios: they share one name and the first takes the focus', async () => {
    setup()
    await openAdvancedSettings()
    const all = await radioNamed(ALL)

    all.focus()

    expect(document.activeElement).toBe(all)
    expect(all.getAttribute('name')).toBe(
      (await radioNamed(MENTIONS)).getAttribute('name')
    )
  })

  it('leaves the switches of the dialog as they were when the level changes', async () => {
    const repository = setup()
    await repository.saveRoomNotificationPrefs(ROOM, {
      ...ALL_OFF,
      desktop: false,
      followAllThreads: true
    })
    await openAdvancedSettings()

    fireEvent.click(await radioNamed(NOTHING))

    await waitFor(async () => {
      expect((await flagsOf(repository)).notificationLevel).toBe('none')
    })
    expect(await flagsOf(repository)).toMatchObject({
      desktop: false,
      followAllThreads: true
    })
  })
})

describe('the length of the mute, in the advanced settings', () => {
  it('is hidden at « All messages »', async () => {
    setup()

    await openAdvancedSettings()
    await expectLevel(ALL)

    expect(screen.queryByRole('combobox', { name: MUTE_LENGTH })).toBeNull()
  })

  it('shows at « Only @mentions » and at « Nothing »', async () => {
    const repository = setup()
    await repository.saveNotificationLevel(ROOM, 'mentions')
    await openAdvancedSettings()

    expect(
      await screen.findByRole('combobox', { name: MUTE_LENGTH })
    ).toBeTruthy()

    fireEvent.click(await radioNamed(NOTHING))
    await expectLevel(NOTHING)

    expect(
      await screen.findByRole('combobox', { name: MUTE_LENGTH })
    ).toBeTruthy()
  })

  it('shows as soon as the user picks a level other than « All messages »', async () => {
    setup()
    await openAdvancedSettings()
    await expectLevel(ALL)

    fireEvent.click(await radioNamed(MENTIONS))

    expect(
      await screen.findByRole('combobox', { name: MUTE_LENGTH })
    ).toBeTruthy()
  })

  it('hides again when the user goes back to « All messages »', async () => {
    const repository = setup()
    await repository.saveNotificationLevel(ROOM, 'mentions')
    await openAdvancedSettings()
    await screen.findByRole('combobox', { name: MUTE_LENGTH })

    fireEvent.click(await radioNamed(ALL))

    await waitFor(() => {
      expect(screen.queryByRole('combobox', { name: MUTE_LENGTH })).toBeNull()
    })
  })

  it('offers the six lengths in order', async () => {
    const repository = setup()
    await repository.saveNotificationLevel(ROOM, 'mentions')
    await openAdvancedSettings()
    const select = await screen.findByRole('combobox', { name: MUTE_LENGTH })

    if (!(select instanceof HTMLSelectElement)) fireEvent.mouseDown(select)
    const options = await screen.findAllByRole('option')

    expect(options.map(option => option.textContent)).toEqual([
      ...LENGTHS.map(([name]) => name),
      UNTIL_BACK_ON
    ])
  })

  it('starts on « Until I turn it back on » for a room muted with no end', async () => {
    const repository = setup()
    await repository.saveNotificationLevel(ROOM, 'none')
    await openAdvancedSettings()

    expect(await shownLength()).toBe(UNTIL_BACK_ON)
  })

  it.each(LENGTHS)(
    'saves the end of the mute at « %s »: now plus its length',
    async (name, length) => {
      const repository = setup()
      await repository.saveNotificationLevel(ROOM, 'mentions')
      await openAdvancedSettings()
      await screen.findByRole('combobox', { name: MUTE_LENGTH })
      const before = Date.now()

      await pickLength(name)

      await waitFor(async () => {
        expect((await flagsOf(repository)).muteUntil).toBeDefined()
      })
      const after = Date.now()
      const { muteUntil = 0 } = await flagsOf(repository)
      expect(muteUntil).toBeGreaterThanOrEqual(before + length)
      expect(muteUntil).toBeLessThanOrEqual(after + length)
    }
  )

  it('keeps the level when a length is picked', async () => {
    const repository = setup()
    await repository.saveNotificationLevel(ROOM, 'none')
    await openAdvancedSettings()
    await screen.findByRole('combobox', { name: MUTE_LENGTH })

    await pickLength('For 1 hour')

    await waitFor(async () => {
      expect((await flagsOf(repository)).muteUntil).toBeDefined()
    })
    expect((await flagsOf(repository)).notificationLevel).toBe('none')
  })

  it('drops the end when « Until I turn it back on » is picked after a timed length', async () => {
    const repository = setup()
    await repository.saveNotificationLevel(ROOM, 'mentions')
    await repository.saveRoomNotificationPrefs(ROOM, {
      ...ALL_OFF,
      muteUntil: Date.now() + HOUR
    })
    await openAdvancedSettings()
    await screen.findByRole('combobox', { name: MUTE_LENGTH })

    await pickLength(UNTIL_BACK_ON)

    await waitFor(async () => {
      expect((await flagsOf(repository)).muteUntil).toBeUndefined()
    })
    expect((await flagsOf(repository)).notificationLevel).toBe('mentions')
  })

  it('drops the end when the user goes back to « All messages »', async () => {
    const repository = setup()
    await repository.saveNotificationLevel(ROOM, 'mentions')
    await repository.saveRoomNotificationPrefs(ROOM, {
      ...ALL_OFF,
      muteUntil: Date.now() + HOUR
    })
    await openAdvancedSettings()
    await expectLevel(MENTIONS)

    fireEvent.click(await radioNamed(ALL))

    await waitFor(async () => {
      expect((await flagsOf(repository)).notificationLevel).toBe('all')
    })
    expect((await flagsOf(repository)).muteUntil).toBeUndefined()
  })

  it('leaves the other switches as they were when a length is picked', async () => {
    const repository = setup()
    await repository.saveNotificationLevel(ROOM, 'mentions')
    await repository.saveRoomNotificationPrefs(ROOM, {
      ...ALL_OFF,
      desktop: false,
      badgeEveryMessage: true
    })
    await openAdvancedSettings()
    await screen.findByRole('combobox', { name: MUTE_LENGTH })

    await pickLength('For 8 hours')

    await waitFor(async () => {
      expect((await flagsOf(repository)).muteUntil).toBeDefined()
    })
    expect(await flagsOf(repository)).toMatchObject({
      desktop: false,
      badgeEveryMessage: true
    })
  })

  it('says a refused save in a toast and shows what is saved', async () => {
    const repository = setup()
    await repository.saveNotificationLevel(ROOM, 'mentions')
    await openAdvancedSettings()
    await screen.findByRole('combobox', { name: MUTE_LENGTH })
    repository.failsRoomNotificationPrefs = true

    await pickLength('For 1 hour')

    expect(await screen.findByRole('alert')).toBeTruthy()
    await waitFor(async () => {
      expect(await shownLength()).toBe(UNTIL_BACK_ON)
    })
    expect((await flagsOf(repository)).muteUntil).toBeUndefined()
  })
})

describe('« Suppress @room », in the advanced settings', () => {
  it('is a switch, off for a room never set', async () => {
    setup()

    await openAdvancedSettings()

    await waitFor(async () => {
      expect((await switchNamed(SUPPRESS)).checked).toBe(false)
    })
  })

  it('shows on when the room already has it', async () => {
    const repository = setup()
    await repository.saveRoomNotificationPrefs(ROOM, {
      ...ALL_OFF,
      suppressRoomMention: true
    })

    await openAdvancedSettings()

    await waitFor(async () => {
      expect((await switchNamed(SUPPRESS)).checked).toBe(true)
    })
  })

  it('saves on at a click, for this room only, the other switches as they were', async () => {
    const repository = setup()
    await repository.saveRoomNotificationPrefs(ROOM, {
      ...ALL_OFF,
      desktop: false
    })
    await openAdvancedSettings()
    await waitFor(async () => {
      expect((await switchNamed(SUPPRESS)).checked).toBe(false)
    })

    fireEvent.click(await switchNamed(SUPPRESS))

    await waitFor(async () => {
      expect(await flagsOf(repository)).toMatchObject({
        suppressRoomMention: true
      })
    })
    expect(await flagsOf(repository)).toMatchObject({ desktop: false })
    expect(
      (await repository.fetchRoomFlags(OTHER)).suppressRoomMention ?? false
    ).toBe(false)
    await waitFor(async () => {
      expect((await switchNamed(SUPPRESS)).checked).toBe(true)
    })
  })

  it('saves off at a second click', async () => {
    const repository = setup()
    await repository.saveRoomNotificationPrefs(ROOM, {
      ...ALL_OFF,
      suppressRoomMention: true
    })
    await openAdvancedSettings()
    await waitFor(async () => {
      expect((await switchNamed(SUPPRESS)).checked).toBe(true)
    })

    fireEvent.click(await switchNamed(SUPPRESS))

    await waitFor(async () => {
      expect((await flagsOf(repository)).suppressRoomMention ?? false).toBe(
        false
      )
    })
  })

  it('is offered whatever the level, « All messages » included', async () => {
    setup()

    await openAdvancedSettings()

    expect(await switchNamed(SUPPRESS)).toBeTruthy()
  })

  it('keeps the level of the room when it is turned on', async () => {
    const repository = setup()
    await repository.saveNotificationLevel(ROOM, 'mentions')
    await openAdvancedSettings()

    fireEvent.click(await switchNamed(SUPPRESS))

    await waitFor(async () => {
      expect(await flagsOf(repository)).toMatchObject({
        suppressRoomMention: true
      })
    })
    expect((await flagsOf(repository)).notificationLevel).toBe('mentions')
  })

  it('says a refused save in a toast and goes back to what is saved', async () => {
    const repository = setup()
    await openAdvancedSettings()
    await waitFor(async () => {
      expect((await switchNamed(SUPPRESS)).checked).toBe(false)
    })
    repository.failsRoomNotificationPrefs = true

    fireEvent.click(await switchNamed(SUPPRESS))

    expect(await screen.findByRole('alert')).toBeTruthy()
    await waitFor(async () => {
      expect((await switchNamed(SUPPRESS)).checked).toBe(false)
    })
  })

  it('follows a change made by another device while the dialog is open', async () => {
    const repository = setup()
    await openAdvancedSettings()
    await waitFor(async () => {
      expect((await switchNamed(SUPPRESS)).checked).toBe(false)
    })

    await repository.saveRoomNotificationPrefs(ROOM, {
      ...ALL_OFF,
      suppressRoomMention: true
    })

    await waitFor(async () => {
      expect((await switchNamed(SUPPRESS)).checked).toBe(true)
    })
  })
})
