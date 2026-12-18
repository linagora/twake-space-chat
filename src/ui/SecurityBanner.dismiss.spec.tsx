/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, screen } from '@testing-library/react'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp } from '@/app/createChatApp'
import { I18nProvider } from '@/app/i18n'
import { type UnlockDeviceOutcome } from '@/application/useCases/unlockDevice'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'
import { renderWithTheme } from '@/test/renderWithTheme'

import { SecurityBanner } from './SecurityBanner'
import { ChatAppProvider } from './chatAppContext'

/*
 * Need of 2026-12-04 (a tester of chat-ng): « the banner is annoying me, dont
 * have an option to turn it off ». The warning « verify this device » can be
 * closed; it stays closed for that account on this device. The error banner
 * that holds the new recovery key (set_up_not_saved) is never closable: the
 * key is lost with it.
 */

jest.mock('react-router', () => ({ useNavigate: () => () => undefined }))

let account = 0
const nextAccount = (): string => `@dismiss${String(++account)}:localhost`

function mount(
  accountKey: string,
  outcome: UnlockDeviceOutcome | null = null
): { unmount: () => void } {
  const encryption = new InMemoryEncryption({ validKey: 'k' })
  const base = createChatApp({
    ...chatPorts(new InMemoryChatRepository({})),
    roomManagement: new InMemoryRoomManagement(),
    encryption,
    verification: encryption,
    analytics: new InMemoryAnalytics()
  })
  const app = {
    ...base,
    encryption: {
      ...base.encryption,
      unlockDevice: outcome ? () => Promise.resolve(outcome) : null
    }
  }
  return renderWithTheme(
    <I18nProvider lang="en">
      <QueryClientProvider client={new QueryClient()}>
        <ChatAppProvider value={{ app, accountKey, userId: accountKey }}>
          <SecurityBanner />
        </ChatAppProvider>
      </QueryClientProvider>
    </I18nProvider>
  )
}

const dismiss = (): HTMLElement =>
  screen.getByRole('button', { name: 'Dismiss' })

it('announces successful automatic device verification', async () => {
  mount(nextAccount(), { status: 'verified_from_vault' })

  const status = await screen.findByTestId('device-unlocked')
  expect(status.textContent).toBe('Device verified')
})

describe('SecurityBanner, closing the warning', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('offers a button to close the warning', async () => {
    mount(nextAccount())

    await screen.findByTestId('security-banner')
    expect(dismiss()).toBeTruthy()
  })

  it('hides the warning when it is closed', async () => {
    mount(nextAccount())
    await screen.findByTestId('security-banner')

    fireEvent.click(dismiss())

    expect(screen.queryByTestId('security-banner')).toBeNull()
  })

  it('keeps the warning closed after a remount, for the same account on this device', async () => {
    const accountKey = nextAccount()
    const first = mount(accountKey)
    await screen.findByTestId('security-banner')
    fireEvent.click(dismiss())
    first.unmount()

    mount(accountKey)

    // The state of the device is read, then the screen had its turn
    await new Promise(resolve => setTimeout(resolve, 100))
    expect(screen.queryByTestId('security-banner')).toBeNull()
  })

  it('keeps the choice under the key of the app, per account', async () => {
    const accountKey = nextAccount()
    mount(accountKey)
    await screen.findByTestId('security-banner')

    const mine = (): string[] =>
      Object.keys(localStorage).filter(key => key.includes(accountKey))
    const before = mine()

    fireEvent.click(dismiss())

    const keys = mine().filter(key => !before.includes(key))
    expect(keys).toHaveLength(1)
    expect(keys[0]?.startsWith('twake-chat.')).toBe(true)
  })

  it('shows the warning of another account that was not closed', async () => {
    const first = mount(nextAccount())
    await screen.findByTestId('security-banner')
    fireEvent.click(dismiss())
    first.unmount()

    mount(nextAccount())

    expect(await screen.findByTestId('security-banner')).toBeTruthy()
  })

  it('never offers to close the error that holds the recovery key', async () => {
    mount(nextAccount(), {
      status: 'set_up_not_saved',
      recoveryKey: 'EsT3 key'
    })

    await screen.findByTestId('keep-recovery-key')
    expect(screen.queryByRole('button', { name: 'Dismiss' })).toBeNull()
  })

  it('shows the error that holds the recovery key even where the warning was closed', async () => {
    // The unlock of an account runs once per page load: the closed state is
    // copied to a second account, whose unlock ends on the error
    const closed = nextAccount()
    const before = Object.keys(localStorage)
    const first = mount(closed)
    await screen.findByTestId('security-banner')
    fireEvent.click(dismiss())
    first.unmount()
    const added = Object.keys(localStorage).filter(
      key => !before.includes(key) && key.includes(closed)
    )
    const other = nextAccount()
    added.forEach(key => {
      localStorage.setItem(
        key.replace(closed, other),
        localStorage.getItem(key) ?? ''
      )
    })

    mount(other, { status: 'set_up_not_saved', recoveryKey: 'EsT3 key' })

    expect(await screen.findByTestId('keep-recovery-key')).toBeTruthy()
  })
})
