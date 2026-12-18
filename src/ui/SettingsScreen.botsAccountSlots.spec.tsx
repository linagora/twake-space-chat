/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp } from '@/app/createChatApp'
import { I18nProvider } from '@/app/i18n'
import { type BotAccount } from '@/domain/botAccount'
import { InMemoryBotAccounts } from '@/test/fakes/InMemoryBotAccounts'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'
import { stubMediaBrowser } from '@/test/renderInChatApp'
import { renderWithTheme } from '@/test/renderWithTheme'

import { SettingsScreen } from './SettingsScreen'
import { ChatAppProvider } from './chatAppContext'

jest.mock('react-router', () => ({
  useNavigate: () => () => undefined,
  useParams: () => ({ section: 'bots' }),
  useLocation: () => ({ pathname: '/settings/bots', search: '', key: 'k' }),
  Navigate: () => null
}))
let mockAccountCount = 5
const mockRemove = jest.fn(() => Promise.resolve())
jest.mock('@/app/session', () => ({
  useSession: () => ({
    signOut: () => Promise.resolve(),
    addSupervisedAccount: () =>
      Promise.resolve({
        app: {
          encryption: {
            unlockDevice: () => Promise.resolve({ status: 'set_up' })
          }
        }
      }),
    removeSupervisedAccount: mockRemove,
    state: {
      status: 'ready',
      activeUserId: '@alice:localhost',
      accounts: Array.from({ length: mockAccountCount }, (_, index) => ({
        userId: `@account${String(index)}:localhost`,
        accountKey: `@account${String(index)}:localhost`
      }))
    }
  })
}))
jest.mock('./AppFrame', () => ({
  FramedShell: ({ start, main }: { start: unknown; main: unknown }) => (
    <>
      {start}
      {main}
    </>
  ),
  useOwnProfile: () => ({ name: 'Ada', mxcUrl: undefined })
}))

function setup(bots: BotAccount[] = []): InMemoryBotAccounts {
  stubMediaBrowser()
  const port = new InMemoryBotAccounts({ bots })
  const app = createChatApp({
    ...chatPorts(new InMemoryChatRepository({})),
    roomManagement: new InMemoryRoomManagement(),
    encryption: new InMemoryEncryption({ validKey: 'k' }),
    verification: new InMemoryEncryption({ validKey: 'k' }),
    analytics: new InMemoryAnalytics(),
    botAccounts: port
  })
  renderWithTheme(
    <I18nProvider lang="en">
      <QueryClientProvider
        client={
          new QueryClient({ defaultOptions: { queries: { retry: false } } })
        }
      >
        <ChatAppProvider
          value={{
            app,
            accountKey: '@alice:localhost',
            userId: '@alice:localhost',
            homeserverUrl: 'https://matrix.test'
          }}
        >
          <SettingsScreen />
        </ChatAppProvider>
      </QueryClientProvider>
    </I18nProvider>
  )
  return port
}

async function createHermes(): Promise<HTMLElement> {
  fireEvent.click(await screen.findByRole('button', { name: 'New bot' }))
  const dialog = await screen.findByRole('dialog', { name: 'Create a bot' })
  fireEvent.change(within(dialog).getByRole('textbox', { name: 'Name' }), {
    target: { value: 'Hermes' }
  })
  fireEvent.click(within(dialog).getByRole('button', { name: 'Create' }))
  return dialog
}

describe('Settings › Bots, with every account slot taken', () => {
  it('refuses to create a bot, says there is no free account, and creates nothing server-side', async () => {
    mockAccountCount = 5
    const port = setup()
    const create = jest.spyOn(port, 'createBot')

    const dialog = await createHermes()

    const alert = await within(dialog).findByRole('alert')
    expect(alert.textContent).toMatch(/account/i)
    expect(create).not.toHaveBeenCalled()
    expect(screen.getByRole('dialog', { name: 'Create a bot' })).toBeTruthy()
  })

  it('creates the bot while a slot is free', async () => {
    mockAccountCount = 4
    const port = setup()
    const create = jest.spyOn(port, 'createBot')

    await createHermes()

    await waitFor(() => {
      expect(create).toHaveBeenCalledTimes(1)
    })
    expect(
      await screen.findByRole('dialog', {
        name: 'Connect “Hermes” to your agent'
      })
    ).toBeTruthy()
  })
})

describe('Settings › Bots, deleting a bot', () => {
  const HERMES = { userId: '@bot.alice.hermes:localhost', name: 'Hermes' }
  beforeEach(() => {
    mockAccountCount = 2
    mockRemove.mockClear()
  })

  async function openDelete(): Promise<HTMLElement> {
    const row = (await screen.findByText('Hermes')).closest('li')
    if (!row) throw new Error('no row')
    fireEvent.click(
      within(row).getByRole('button', { name: 'More actions for Hermes' })
    )
    fireEvent.click(
      await screen.findByRole('menuitem', { name: /^Delete bot/ })
    )
    return screen.findByRole('dialog', { name: 'Delete this bot?' })
  }

  it('also removes its supervised account from this browser', async () => {
    setup([HERMES])
    const dialog = await openDelete()

    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' }))

    await waitFor(() => {
      expect(mockRemove).toHaveBeenCalledWith(HERMES.userId)
    })
  })

  it('keeps its account when the deletion fails', async () => {
    const port = setup([HERMES])
    const dialog = await openDelete()
    port.failNext('request_failed')

    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' }))

    await within(dialog).findByRole('alert')
    expect(mockRemove).not.toHaveBeenCalled()
  })
})
