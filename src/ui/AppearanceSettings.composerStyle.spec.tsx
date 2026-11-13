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
 * choices, the new one (one row of small tools under the field, the
 * default) and the classic one (the bar of formats over the text, a round
 * Send beside the field). The choice is kept in the account, and the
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
  options: { saved?: 'new' | 'classic'; withComposer?: boolean } = {}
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

const group = (): Promise<HTMLElement> =>
  screen.findByRole('radiogroup', { name: 'Composer' })
const radio = (name: string): HTMLInputElement =>
  within(screen.getByRole('radiogroup', { name: 'Composer' })).getByRole(
    'radio',
    { name: new RegExp(`^${name}`) }
  )

describe('the composer in Settings › Appearance', () => {
  it('offers the new and the classic composer, the new one chosen on a fresh account', async () => {
    renderSettings()
    await group()

    await waitFor(() => {
      expect(radio('New').checked).toBe(true)
    })
    expect(radio('Classic').checked).toBe(false)
  })

  it('names the choices in one or two words, on one line', async () => {
    renderSettings()
    await group()

    for (const choice of ['new', 'classic']) {
      const label = screen
        .getByTestId(`composer-style-${choice}`)
        .closest('label')
        ?.querySelector('p, span.MuiTypography-root')?.textContent
      expect(label?.trim().split(/\s+/).length).toBeLessThanOrEqual(2)
    }
  })

  it('shows the classic composer chosen when the account holds it', async () => {
    renderSettings({ saved: 'classic' })
    await group()

    await waitFor(() => {
      expect(radio('Classic').checked).toBe(true)
    })
    expect(radio('New').checked).toBe(false)
  })

  it('keeps « Classic » in the account, and counts the choice', async () => {
    const { repository, analytics } = renderSettings()
    await group()

    fireEvent.click(screen.getByTestId('composer-style-classic'))

    await waitFor(() => {
      expect(repository.composerStyle).toBe('classic')
    })
    await waitFor(() => {
      expect(radio('Classic').checked).toBe(true)
    })
    expect(analytics.events).toContainEqual({
      name: 'composer_style_changed',
      style: 'classic',
      input: 'pointer'
    })
  })

  it('goes back to the new composer, kept in the account too', async () => {
    const { repository, analytics } = renderSettings({ saved: 'classic' })
    await group()

    fireEvent.click(screen.getByTestId('composer-style-new'))

    await waitFor(() => {
      expect(repository.composerStyle).toBe('new')
    })
    expect(analytics.events).toContainEqual({
      name: 'composer_style_changed',
      style: 'new',
      input: 'pointer'
    })
  })
})

describe('the composer of the room follows the choice, without a reload', () => {
  it('is the new composer on a fresh account: no bar of formats, « Aa » in the row', async () => {
    renderSettings({ withComposer: true })
    await group()

    expect(screen.queryByRole('toolbar')).toBeNull()
    expect(screen.queryByTestId('composer-formatting-toggle')).not.toBeNull()
  })

  it('is the classic composer when the account holds it: the bar of formats over the text, no « Aa »', async () => {
    renderSettings({ saved: 'classic', withComposer: true })
    await group()

    await waitFor(() => {
      expect(screen.queryByRole('toolbar')).not.toBeNull()
    })
    expect(screen.queryByTestId('composer-formatting-toggle')).toBeNull()
  })

  it('turns classic on choosing « Classic », and back to the row on choosing « New »', async () => {
    renderSettings({ withComposer: true })
    await group()

    fireEvent.click(screen.getByTestId('composer-style-classic'))
    await waitFor(() => {
      expect(screen.queryByRole('toolbar')).not.toBeNull()
    })
    expect(screen.queryByTestId('composer-formatting-toggle')).toBeNull()
    expect(screen.queryByTestId('format-bullet_list')).not.toBeNull()

    fireEvent.click(screen.getByTestId('composer-style-new'))
    await waitFor(() => {
      expect(screen.queryByRole('toolbar')).toBeNull()
    })
    expect(screen.queryByTestId('composer-formatting-toggle')).not.toBeNull()
  })

  it('follows a choice made on another device, through the account data', async () => {
    const { repository } = renderSettings({ withComposer: true })
    await group()
    expect(screen.queryByRole('toolbar')).toBeNull()

    // Another device wrote it: the repository tells the screens it changed
    await repository.saveComposerStyle('classic')

    await waitFor(() => {
      expect(screen.queryByRole('toolbar')).not.toBeNull()
    })
  })
})
