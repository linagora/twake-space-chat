/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { screen } from '@testing-library/react'

import { MenuList } from '@linagora/twake-mui'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { type ReadyAccount } from '@/app/session'
import { createChatApp } from '@/app/createChatApp'
import { I18nProvider } from '@/app/i18n'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'
import { renderWithTheme } from '@/test/renderWithTheme'

import { AccountMenuItems } from './AccountsSettings'
import { ChatAppProvider } from './chatAppContext'

/*
 * D937: the account switcher shows a supervised bot account with the label
 * « Bot · supervised »; a person's account has none.
 */
const ALICE = '@alice:test'
const BOT = '@bot.alice.hermes:test'

const appOf = (): ReadyAccount['app'] =>
  createChatApp({
    ...chatPorts(new InMemoryChatRepository({})),
    roomManagement: new InMemoryRoomManagement(),
    encryption: new InMemoryEncryption({ validKey: 'k' }),
    verification: new InMemoryEncryption({ validKey: 'k' }),
    analytics: new InMemoryAnalytics()
  })

const accountOf = (userId: string, isSupervised: boolean): ReadyAccount => ({
  app: appOf(),
  userId,
  homeserverUrl: 'https://test',
  accountKey: userId,
  platform: null,
  isSupervised
})

let mockAccounts: ReadyAccount[] = []
jest.mock('./accounts', () => ({
  useAccounts: () => ({ accounts: mockAccounts, activeUserId: ALICE }),
  useAccountsUnread: () => new Map()
}))
jest.mock('@/app/session', () => ({
  useSession: () => ({ switchAccount: jest.fn() })
}))

function show(): void {
  renderWithTheme(
    <I18nProvider lang="en">
      <QueryClientProvider client={new QueryClient()}>
        <ChatAppProvider
          value={{ app: appOf(), accountKey: ALICE, userId: ALICE }}
        >
          <MenuList>
            <AccountMenuItems
              onClose={() => undefined}
              onAdd={() => undefined}
            />
          </MenuList>
        </ChatAppProvider>
      </QueryClientProvider>
    </I18nProvider>
  )
}

describe('the account switcher', () => {
  it('labels a supervised bot account « Bot · supervised », and only that one', () => {
    mockAccounts = [accountOf(ALICE, false), accountOf(BOT, true)]

    show()

    const labels = screen.getAllByText('Bot · supervised')
    expect(labels).toHaveLength(1)
    const bot = screen
      .getAllByTestId('account-switch')
      .find(item => item.dataset.userId === BOT)
    expect(bot?.textContent).toContain('Bot · supervised')
    const person = screen
      .getAllByTestId('account-switch')
      .find(item => item.dataset.userId === ALICE)
    expect(person?.textContent).not.toContain('Bot')
  })
})
