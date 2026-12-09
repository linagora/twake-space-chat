/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, screen, waitFor } from '@testing-library/react'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp } from '@/app/createChatApp'
import { I18nProvider } from '@/app/i18n'
import { type DeviceSecurity } from '@/domain/encryption'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'
import { renderWithTheme } from '@/test/renderWithTheme'

import { SecuritySettings } from './SecuritySettings'
import { ChatAppProvider } from './chatAppContext'

/*
 * Need of 2026-12-04 (a tester of chat-ng): the banner can be closed, and it
 * was the only way to the verification of the device. Settings › Security
 * offers it while this device is not verified.
 */

const ACCOUNT = '@a:localhost'

function setup(security: DeviceSecurity): void {
  const encryption = new InMemoryEncryption({ validKey: 'k', security })
  const app = createChatApp({
    ...chatPorts(new InMemoryChatRepository({})),
    roomManagement: new InMemoryRoomManagement(),
    encryption,
    verification: encryption,
    analytics: new InMemoryAnalytics()
  })
  renderWithTheme(
    <I18nProvider lang="en">
      <QueryClientProvider client={new QueryClient()}>
        <ChatAppProvider value={{ app, accountKey: ACCOUNT, userId: ACCOUNT }}>
          <SecuritySettings />
        </ChatAppProvider>
      </QueryClientProvider>
    </I18nProvider>
  )
}

const UNVERIFIED: DeviceSecurity = {
  isDeviceVerified: false,
  hasKeyBackup: true,
  hasSecretStorage: true
}

describe('SecuritySettings, verifying this device', () => {
  it('offers « Verify this device » while the device is not verified, and it opens the dialog', async () => {
    setup(UNVERIFIED)

    fireEvent.click(
      await screen.findByRole('button', { name: 'Verify this device' })
    )

    expect(await screen.findByTestId('verify-device-dialog')).toBeTruthy()
  })

  it('offers nothing to verify on a device that is verified', async () => {
    setup({ ...UNVERIFIED, isDeviceVerified: true })

    await screen.findByTestId('device-list')
    await waitFor(() => {
      expect(
        screen.queryByRole('button', { name: 'Verify this device' })
      ).toBeNull()
    })
  })

  it('offers nothing to verify with when the account has no key backup and no secret storage', async () => {
    setup({
      isDeviceVerified: false,
      hasKeyBackup: false,
      hasSecretStorage: false
    })

    await screen.findByTestId('device-list')
    await waitFor(() => {
      expect(
        screen.queryByRole('button', { name: 'Verify this device' })
      ).toBeNull()
    })
  })
})
