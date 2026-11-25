/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, screen, waitFor } from '@testing-library/react'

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

const previewSwitch = (): Promise<HTMLInputElement> =>
  screen.findByRole<HTMLInputElement>('switch', { name: 'Markdown preview' })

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

describe('« Markdown preview » in Settings › Appearance', () => {
  it('offers the switch, off on a device that never chose', async () => {
    renderSettings()

    expect((await previewSwitch()).checked).toBe(false)
  })

  it('is named « Aperçu Markdown » in French', async () => {
    renderSettings({ lang: 'fr' })

    expect(
      await screen.findByRole('switch', { name: 'Aperçu Markdown' })
    ).toBeTruthy()
  })

  it('keeps « on » on this device, with the other display choices, and counts it', async () => {
    const { analytics } = renderSettings()

    fireEvent.click(await previewSwitch())

    await waitFor(async () => {
      expect((await previewSwitch()).checked).toBe(true)
    })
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
    expect((await previewSwitch()).checked).toBe(true)

    fireEvent.click(await previewSwitch())

    await waitFor(async () => {
      expect((await previewSwitch()).checked).toBe(false)
    })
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
    expect(screen.queryByTestId('composer-preview')).toBeNull()
    expect(field().textContent).toBe('Salut **ça va** ?')
  })

  it('shows the eye once the switch is on, and it previews the message', async () => {
    renderSettings({ withComposer: true })
    fireEvent.click(await previewSwitch())

    await waitFor(() => {
      expect(eyesInRoom()).toHaveLength(1)
    })
    typeInto('Salut **ça va** ?')
    fireEvent.click(eyeInRoom())

    expect(screen.getByTestId('composer-preview').textContent).toBe(
      'Salut ça va ?'
    )
  })

  it('shows the eye when the device already holds « on »', async () => {
    saveDisplayPreferences({ markdownPreview: true })
    renderSettings({ withComposer: true })
    await previewSwitch()

    expect(eyesInRoom()).toHaveLength(1)
  })

  it('hides the eye again once the switch is off', async () => {
    saveDisplayPreferences({ markdownPreview: true })
    renderSettings({ withComposer: true })
    expect(eyesInRoom()).toHaveLength(1)

    fireEvent.click(await previewSwitch())

    await waitFor(() => {
      expect(eyesInRoom()).toHaveLength(0)
    })
  })

  it('gives the text back to edit, unchanged, when turned off while the preview shows', async () => {
    saveDisplayPreferences({ markdownPreview: true })
    renderSettings({ withComposer: true })
    await previewSwitch()
    typeInto('Salut **ça va** ?')
    fireEvent.click(eyeInRoom())
    expect(screen.getByTestId('composer-preview')).toBeTruthy()

    fireEvent.click(await previewSwitch())

    await waitFor(() => {
      expect(screen.queryByTestId('composer-preview')).toBeNull()
    })
    expect(eyesInRoom()).toHaveLength(0)
    expect(field().textContent).toBe('Salut **ça va** ?')
  })
})
