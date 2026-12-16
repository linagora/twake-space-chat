/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'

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

/*
 * Settings › Appearance, the composer (need of Clément, 2026-11-13): two
 * choices, Modern (one row of small tools under the field, the default) and
 * Compact (one row: « + », the field with its tools, a round Send; replaces
 * Classic, need of 2026-12-16). The choice is kept in the account, and the
 * composer of the room follows it without a reload.
 */

jest.mock('react-router', () => ({
  useNavigate: () => () => undefined,
  useSearchParams: () => [new URLSearchParams(), () => undefined],
  useLocation: () => ({ pathname: '/settings/appearance', search: '' })
}))
jest.mock('@/app/embedSignIn', () => ({ isEmbedded: () => false }))

const ACCOUNT = '@me:twake.app'
const ROOM = '!room:localhost'

beforeEach(() => {
  Object.defineProperty(window, 'innerWidth', {
    configurable: true,
    value: 1300
  })
  Object.defineProperty(window.screen, 'width', {
    configurable: true,
    value: 1920
  })
  localStorage.clear()
})

afterEach(() => {
  localStorage.clear()
})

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
  options: { saved?: 'new' | 'compact'; withComposer?: boolean } = {}
): { repository: InMemoryChatRepository; analytics: InMemoryAnalytics } => {
  const repository = new InMemoryChatRepository({})
  if (options.saved) repository.composerStyle = options.saved
  const analytics = new InMemoryAnalytics()
  const app = createChatApp({
    ...chatPorts(repository),
    roomManagement: new InMemoryRoomManagement(),
    encryption: new InMemoryEncryption({ validKey: 'k' }),
    verification: new InMemoryEncryption({ validKey: 'k' }),
    analytics
  })
  renderWithTheme(
    <I18nProvider lang="en">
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
  return { repository, analytics }
}

/** The real composer: the previews of the settings draw one too, inert. */
const inRoom = (testId: string): HTMLElement[] =>
  screen.queryAllByTestId(testId).filter(el => !el.closest('[inert]'))

/** The two choices are radios, found by their test id once the page is up. */
const group = (): Promise<HTMLElement> =>
  screen.findByTestId('composer-style-new')
const radio = (choice: 'new' | 'compact'): HTMLInputElement =>
  screen.getByTestId<HTMLInputElement>(`composer-style-${choice}`)

describe('the composer in Settings › Appearance', () => {
  it('offers the Modern and the Compact composer, the new one chosen on a fresh account', async () => {
    renderSettings()
    await group()

    await waitFor(() => {
      expect(radio('new').checked).toBe(true)
    })
    expect(radio('compact').checked).toBe(false)
  })

  it('names the choices in one or two words, on one line, the compact one « Compact »', async () => {
    renderSettings()
    await group()

    // The name of a card is its label; its preview is drawn, not read
    // (2026-11-14): one word each, so one line
    const choicesGroup = radio('new').closest<HTMLElement>(
      '[role="radiogroup"]'
    )
    if (!choicesGroup) throw new Error('the composer choices have no group')
    const composerChoices = within(choicesGroup)
    expect(composerChoices.getByRole('radio', { name: 'Compact' })).toBe(
      radio('compact')
    )
    expect(composerChoices.getByRole('radio', { name: 'Modern' })).toBe(
      radio('new')
    )
  })

  it('shows the compact composer chosen when the account holds it', async () => {
    renderSettings({ saved: 'compact' })
    await group()

    await waitFor(() => {
      expect(radio('compact').checked).toBe(true)
    })
    expect(radio('new').checked).toBe(false)
  })

  it('keeps « Compact » in the account, and counts the choice', async () => {
    const { repository, analytics } = renderSettings()
    await group()

    fireEvent.click(screen.getByTestId('composer-style-compact'))

    await waitFor(() => {
      expect(repository.composerStyle).toBe('compact')
    })
    await waitFor(() => {
      expect(radio('compact').checked).toBe(true)
    })
    expect(analytics.events).toContainEqual({
      name: 'composer_style_changed',
      style: 'compact',
      input: 'pointer',
      source: 'settings',
      viewport: '1280-1679',
      screen: '1680-up'
    })
  })

  it('goes back to the new composer, kept in the account too', async () => {
    const { repository, analytics } = renderSettings({ saved: 'compact' })
    await group()
    await waitFor(() => {
      expect(radio('compact').checked).toBe(true)
    })

    fireEvent.click(screen.getByTestId('composer-style-new'))

    await waitFor(() => {
      expect(repository.composerStyle).toBe('new')
    })
    expect(analytics.events).toContainEqual({
      name: 'composer_style_changed',
      style: 'new',
      input: 'pointer',
      source: 'settings',
      viewport: '1280-1679',
      screen: '1680-up'
    })
  })
})

/** « + » of the room stands outside the field in Compact, inside it in Modern. */
const plusIsOutsideField = (): boolean => {
  const plus = inRoom('composer-attach')
  return (
    plus.length > 0 &&
    plus.every(el => !el.closest('[data-testid="composer-field"]'))
  )
}

describe('the composer of the room follows the choice, without a reload', () => {
  it('is the Modern composer on a fresh account: « + » in the field', async () => {
    renderSettings({ withComposer: true })
    await group()

    expect(inRoom('composer-attach')).not.toHaveLength(0)
    expect(plusIsOutsideField()).toBe(false)
  })

  it('is the Compact composer when the account holds it: « + » outside the field', async () => {
    renderSettings({ saved: 'compact', withComposer: true })
    await group()

    await waitFor(() => {
      expect(plusIsOutsideField()).toBe(true)
    })
  })

  it('turns Compact on choosing « Compact », and back to Modern on choosing « Modern »', async () => {
    renderSettings({ withComposer: true })
    await group()

    fireEvent.click(screen.getByTestId('composer-style-compact'))
    await waitFor(() => {
      expect(plusIsOutsideField()).toBe(true)
    })

    fireEvent.click(screen.getByTestId('composer-style-new'))
    await waitFor(() => {
      expect(plusIsOutsideField()).toBe(false)
    })
  })
})
