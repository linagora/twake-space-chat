/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, screen, waitFor } from '@testing-library/react'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp, type ChatApp } from '@/app/createChatApp'
import { I18nProvider } from '@/app/i18n'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'
import { renderWithTheme } from '@/test/renderWithTheme'

import { DeviceVerificationDialog } from './DeviceVerificationDialog'
import { ChatAppProvider } from './chatAppContext'

// The Matrix client lives in a shared worker (D19): a reload mounts the
// dialog again on the same client, which kept its verification
function setup(phase: 'done' | 'cancelled' = 'done'): {
  verification: InMemoryEncryption
  analytics: InMemoryAnalytics
  fetches: jest.SpyInstance
  mount: () => () => void
} {
  const verification = new InMemoryEncryption({ validKey: 'k' })
  verification.verification = {
    phase,
    peer: '@bob:localhost',
    emojis: [],
    qrCode: null
  }
  const fetches = jest.spyOn(verification, 'fetchVerification')
  const analytics = new InMemoryAnalytics()
  const app: ChatApp = createChatApp({
    ...chatPorts(new InMemoryChatRepository({})),
    roomManagement: new InMemoryRoomManagement(),
    encryption: new InMemoryEncryption({ validKey: 'k' }),
    verification,
    analytics
  })
  const mount = (): (() => void) =>
    renderWithTheme(
      <I18nProvider lang="en">
        <QueryClientProvider client={new QueryClient()}>
          <ChatAppProvider
            value={{ app, accountKey: '@a:localhost', userId: '@a:localhost' }}
          >
            <DeviceVerificationDialog />
          </ChatAppProvider>
        </QueryClientProvider>
      </I18nProvider>
    ).unmount
  return { verification, analytics, fetches, mount }
}

/** Mounted again, once the dialog read the verification of the client. */
async function remount(
  mount: () => () => void,
  fetches: jest.SpyInstance
): Promise<void> {
  const before = fetches.mock.calls.length
  mount()
  await waitFor(() => {
    expect(fetches.mock.calls.length).toBeGreaterThan(before)
  })
  // The answer of the fetch reaches the screen
  await act(async () => {
    await fetches.mock.results.at(-1)?.value
  })
}

describe('DeviceVerificationDialog, a finished verification', () => {
  it('shows that the person is verified', async () => {
    const { mount } = setup()

    mount()

    expect(await screen.findByText('Person verified')).not.toBeNull()
    expect(
      screen.getByText(
        'You trust @bob:localhost: you will know if their identity changes.'
      )
    ).not.toBeNull()
  })

  it('stays closed after a reload once the user closed it', async () => {
    const { mount, fetches } = setup()
    const unmount = mount()
    await screen.findByText('Person verified')

    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    await waitFor(() => {
      expect(screen.queryByTestId('verification-dialog')).toBeNull()
    })
    unmount()
    await remount(mount, fetches)

    expect(screen.queryByText('Person verified')).toBeNull()
    expect(screen.queryByTestId('verification-dialog')).toBeNull()
  })

  it('still shows after a reload while the user has not closed it', async () => {
    const { mount, fetches } = setup()
    const unmount = mount()
    await screen.findByText('Person verified')

    unmount()
    await remount(mount, fetches)

    expect(await screen.findByText('Person verified')).not.toBeNull()
  })

  it('closing it cancels nothing', async () => {
    const { mount, analytics } = setup()
    mount()
    await screen.findByText('Person verified')

    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    await waitFor(() => {
      expect(screen.queryByTestId('verification-dialog')).toBeNull()
    })

    expect(analytics.events.map(event => event.name)).not.toContain(
      'verification_cancelled'
    )
  })
})

describe('DeviceVerificationDialog, a stopped verification', () => {
  it('closed, it stays closed after a reload and cancels nothing', async () => {
    const { mount, fetches, analytics } = setup('cancelled')
    const unmount = mount()
    await screen.findByText('Verification stopped')

    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    await waitFor(() => {
      expect(screen.queryByTestId('verification-dialog')).toBeNull()
    })
    unmount()
    await remount(mount, fetches)

    expect(screen.queryByText('Verification stopped')).toBeNull()
    expect(screen.queryByTestId('verification-dialog')).toBeNull()
    expect(analytics.events.map(event => event.name)).not.toContain(
      'verification_cancelled'
    )
  })
})
