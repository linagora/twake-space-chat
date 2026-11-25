/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp } from '@/app/createChatApp'
import { I18nProvider } from '@/app/i18n'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'
import { renderWithTheme } from '@/test/renderWithTheme'
import { withToasts } from '@/test/withToasts'

import { AppearanceSettings } from './AppearanceSettings'
import { ConversationComposer } from './ConversationComposer'
import { ChatAppProvider } from './chatAppContext'
import { saveDisplayPreferences } from './displayPreferences'

/*
 * The eye of the Markdown preview of the composer (D803) is hidden by
 * default (Clément, 2026-11-25). The user turns it on from Settings ›
 * Appearance: one switch, « Markdown preview » (FR « Aperçu Markdown »), off
 * by default, kept on this device with the other display choices. On, the
 * composer of the room shows the eye as before; off, no eye and no preview.
 * A change of the switch is a user action: it is counted.
 *
 * Clément, 2026-11-25 (later): the choice gets a picture, as the other
 * choices of Settings › Personalization: two cards, « Off » and « On », each
 * an inert composer holding some Markdown (`**bold**`, `_italic_`); « On »
 * also shows the message formatted, as the eye of the composer draws it.
 * Same preference, same analytics event as the switch had.
 */

jest.mock('react-router', () => ({
  useNavigate: () => () => undefined,
  useSearchParams: () => [new URLSearchParams(), () => undefined],
  useLocation: () => ({ pathname: '/settings/appearance', search: '' })
}))
jest.mock('@/app/embedSignIn', () => ({ isEmbedded: () => false }))

const ACCOUNT = '@me:twake.app'
const ROOM = '!room:localhost'
const STORED = 'twake-chat.display'

beforeAll(() => {
  // jsdom has no media queries: none matches
  Object.assign(window, {
    matchMedia: (query: string) => ({
      matches: false,
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      addListener: () => undefined,
      removeListener: () => undefined
    })
  })
})

beforeEach(() => {
  localStorage.clear()
  // The choices of the device live for the page: each test starts off
  saveDisplayPreferences({ markdownPreview: false })
  localStorage.clear()
})

afterEach(() => {
  localStorage.clear()
})

const roomComposer = (): React.ReactElement => (
  <ConversationComposer
    roomId={ROOM}
    placeholder="Message"
    messageActions={
      {
        composer: {
          key: 'composer',
          context: null,
          initialText: '',
          initialPicked: [],
          onPickedChange: () => undefined,
          onSend: () => undefined,
          onTextChange: () => undefined,
          editLatest: () => false
        }
      } as never
    }
    uploads={
      {
        composerFocus: { current: null },
        gif: { tab: null },
        attach: () => undefined,
        drive: { button: undefined },
        attachments: { composerAttachments: undefined, confirm: jest.fn() }
      } as never
    }
    botCommands={{ commands: [], suggest: () => [] }}
    messages={[]}
    report={() => undefined}
  />
)

const renderSettings = (
  options: { lang?: 'en' | 'fr'; withComposer?: boolean } = {}
): { analytics: InMemoryAnalytics } => {
  const analytics = new InMemoryAnalytics()
  const app = createChatApp({
    ...chatPorts(new InMemoryChatRepository({})),
    roomManagement: new InMemoryRoomManagement(),
    encryption: new InMemoryEncryption({ validKey: 'k' }),
    verification: new InMemoryEncryption({ validKey: 'k' }),
    analytics
  })
  renderWithTheme(
    <I18nProvider lang={options.lang ?? 'en'}>
      <QueryClientProvider
        client={
          new QueryClient({ defaultOptions: { queries: { retry: false } } })
        }
      >
        <ChatAppProvider value={{ app, accountKey: ACCOUNT, userId: ACCOUNT }}>
          {withToasts(
            <>
              <AppearanceSettings />
              {options.withComposer ? roomComposer() : null}
            </>
          )}
        </ChatAppProvider>
      </QueryClientProvider>
    </I18nProvider>
  )
  return { analytics }
}

/** The cards of « Markdown preview », a radio group named after it. */
const previewGroup = (name = 'Markdown preview'): Promise<HTMLElement> =>
  screen.findByRole('radiogroup', { name })
const previewCard = async (choice: 'Off' | 'On'): Promise<HTMLInputElement> =>
  within(await previewGroup()).getByRole<HTMLInputElement>('radio', {
    name: choice
  })
/** What a card shows under its radio: its picture. */
const pictureOf = (radio: HTMLElement): HTMLElement => {
  const card = radio.closest('label')
  if (!card) throw new Error('no card around the radio')
  const picture = card.querySelector<HTMLElement>('[inert]')
  if (!picture) throw new Error('no inert picture in the card')
  return picture
}
/** Turns the preview on or off, from its card, as a user would. */
const choose = async (choice: 'Off' | 'On'): Promise<void> => {
  fireEvent.click(await previewCard(choice))
  await waitFor(async () => {
    expect((await previewCard(choice)).checked).toBe(true)
  })
}

/** The real composer: the cards of the settings draw composers too, inert. */
const eyesInRoom = (): HTMLElement[] =>
  screen
    .queryAllByRole('button', { name: 'Preview' })
    .filter(el => !el.closest('[inert]'))
const eyeInRoom = (): HTMLElement => {
  const [eye] = eyesInRoom()
  if (!eye) throw new Error('no eye in the composer of the room')
  return eye
}

const field = (): HTMLElement =>
  screen.getByRole('textbox', { name: 'Message' })

// The browser writes the page, then says so with an input event
const typeInto = (value: string): void => {
  const input = field()
  act(() => {
    input.focus()
  })
  input.textContent = value
  const node = input.firstChild ?? input
  document
    .getSelection()
    ?.setBaseAndExtent(node, value.length, node, value.length)
  fireEvent.input(input)
}

const storedPreview = (): unknown =>
  (JSON.parse(localStorage.getItem(STORED) ?? '{}') as Record<string, unknown>)
    .markdownPreview

/** The preview of the composer of the room, not the one of a card. */
const previewInRoom = (): HTMLElement | null =>
  screen
    .queryAllByTestId('composer-preview')
    .find(el => !el.closest('[inert]')) ?? null

describe('« Markdown preview » in Settings › Appearance', () => {
  it('offers two cards, « Off » chosen on a device that never chose', async () => {
    renderSettings()

    expect((await previewCard('Off')).checked).toBe(true)
    expect((await previewCard('On')).checked).toBe(false)
    // The ids the e2e and the analytics of clicks find them by, after the
    // other cards (`density-…`, `composer-style-…`)
    expect(await previewCard('Off')).toBe(
      screen.getByTestId('markdown-preview-off')
    )
    expect(await previewCard('On')).toBe(
      screen.getByTestId('markdown-preview-on')
    )
  })

  it('draws the choice as cards, no more as a switch', async () => {
    renderSettings()
    await previewGroup()

    expect(
      screen.queryByRole('switch', { name: 'Markdown preview' })
    ).toBeNull()
  })

  it('is named « Aperçu Markdown » in French', async () => {
    renderSettings({ lang: 'fr' })

    const group = await previewGroup('Aperçu Markdown')
    expect(within(group).getAllByRole('radio')).toHaveLength(2)
  })

  it('shows on each card a composer holding Markdown, inert', async () => {
    renderSettings()

    for (const choice of ['Off', 'On'] as const) {
      const picture = pictureOf(await previewCard(choice))
      // Nothing in it takes the focus nor is read aloud
      expect(picture.closest('[aria-hidden="true"]')).not.toBeNull()
      expect(picture.textContent).toMatch(/bold/)
      expect(picture.textContent).toMatch(/italic/)
    }
  })

  it('shows on « Off » the Markdown as typed, nothing formatted', async () => {
    renderSettings()

    const picture = pictureOf(await previewCard('Off'))
    expect(picture.textContent).toContain('**bold**')
    expect(picture.textContent).toContain('_italic_')
    expect(picture.querySelector('strong, b')).toBeNull()
    expect(picture.querySelector('em, i')).toBeNull()
  })

  it('shows on « On » the message formatted, as the eye of the composer draws it', async () => {
    renderSettings()

    const picture = pictureOf(await previewCard('On'))
    const formatted = within(picture).getByTestId('composer-preview')
    expect(formatted.querySelector('strong, b')?.textContent).toBe('bold')
    expect(formatted.querySelector('em, i')?.textContent).toBe('italic')
    expect(formatted.textContent).not.toContain('**')
  })

  it('keeps « on » on this device, with the other display choices, and counts it', async () => {
    const { analytics } = renderSettings()

    await choose('On')

    expect((await previewCard('Off')).checked).toBe(false)
    expect(storedPreview()).toBe(true)
    expect(analytics.events).toContainEqual({
      name: 'display_setting_changed',
      setting: 'markdown_preview',
      value: 'true',
      input: 'pointer'
    })
  })

  it('turns back off, kept and counted too', async () => {
    saveDisplayPreferences({ markdownPreview: true })
    const { analytics } = renderSettings()
    expect((await previewCard('On')).checked).toBe(true)

    await choose('Off')

    expect(storedPreview()).toBe(false)
    expect(analytics.events).toContainEqual({
      name: 'display_setting_changed',
      setting: 'markdown_preview',
      value: 'false',
      input: 'pointer'
    })
  })
})

describe('the composer of the room follows « Markdown preview », without a reload', () => {
  it('has no eye on a device that never chose, even with Markdown typed', async () => {
    renderSettings({ withComposer: true })
    await screen.findByRole('textbox', { name: 'Message' })

    typeInto('Salut **ça va** ?')

    expect(eyesInRoom()).toHaveLength(0)
    expect(previewInRoom()).toBeNull()
    expect(field().textContent).toBe('Salut **ça va** ?')
  })

  it('shows the eye once « On » is chosen, and it previews the message', async () => {
    renderSettings({ withComposer: true })
    await choose('On')

    await waitFor(() => {
      expect(eyesInRoom()).toHaveLength(1)
    })
    typeInto('Salut **ça va** ?')
    fireEvent.click(eyeInRoom())

    expect(previewInRoom()?.textContent).toBe('Salut ça va ?')
  })

  it('shows the eye when the device already holds « on »', async () => {
    saveDisplayPreferences({ markdownPreview: true })
    renderSettings({ withComposer: true })
    await previewGroup()

    expect(eyesInRoom()).toHaveLength(1)
  })

  it('hides the eye again once « Off » is chosen', async () => {
    saveDisplayPreferences({ markdownPreview: true })
    renderSettings({ withComposer: true })
    expect(eyesInRoom()).toHaveLength(1)

    await choose('Off')

    await waitFor(() => {
      expect(eyesInRoom()).toHaveLength(0)
    })
  })

  it('gives the text back to edit, unchanged, when turned off while the preview shows', async () => {
    saveDisplayPreferences({ markdownPreview: true })
    renderSettings({ withComposer: true })
    await previewGroup()
    typeInto('Salut **ça va** ?')
    fireEvent.click(eyeInRoom())
    expect(previewInRoom()).not.toBeNull()

    await choose('Off')

    await waitFor(() => {
      expect(previewInRoom()).toBeNull()
    })
    expect(eyesInRoom()).toHaveLength(0)
    expect(field().textContent).toBe('Salut **ça va** ?')
  })
})
