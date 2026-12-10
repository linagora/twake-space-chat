/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, screen } from '@testing-library/react'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp } from '@/app/createChatApp'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'
import { renderInChatApp } from '@/test/renderInChatApp'
import { renderWithTheme } from '@/test/renderWithTheme'

import { VerifyDeviceDialog } from './VerifyDeviceDialog'
import { ChatAppProvider } from './chatAppContext'

jest.mock('./useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key, lang: 'en' })
}))

/*
 * Need of issue #1571: a refused key said a generic « invalid » and the user
 * did not know what to do; « backup not ready » read as the generic failure.
 * Translation keys asserted (the mock of useI18n returns the key):
 * - `security.invalidKey`: why (the key or phrase does not open the secret
 *   storage of this account) and what to do (the key or phrase of the last
 *   reset, verify from another device, or reset the identity);
 * - `security.backupNotReady`: try again in a moment, or use another device.
 */

async function submit(key: string): Promise<void> {
  fireEvent.change(await screen.findByTestId('recovery-key'), {
    target: { value: key }
  })
  fireEvent.click(screen.getByTestId('recovery-key-submit'))
}

describe('VerifyDeviceDialog, a refused key', () => {
  it('says why and what to do, not only that the key is invalid', async () => {
    renderInChatApp(
      <VerifyDeviceDialog open onClose={() => undefined} />,
      new InMemoryChatRepository({}),
      new InMemoryRoomManagement()
    )

    await submit('a-wrong-key')

    const alert = await screen.findByRole('alert')
    expect(alert.textContent).toBe('security.invalidKey')
    expect(screen.queryByText('security.invalid')).toBeNull()
    expect(screen.queryByText('security.failed')).toBeNull()
  })

  it('keeps the other device as a way out next to the message', async () => {
    renderInChatApp(
      <VerifyDeviceDialog open onClose={() => undefined} />,
      new InMemoryChatRepository({})
    )

    await submit('a-wrong-key')
    await screen.findByRole('alert')

    expect(screen.getByTestId('verify-with-device')).toBeTruthy()
  })
})

describe('VerifyDeviceDialog, a backup not ready', () => {
  it('shows its own advice, not the generic failure', async () => {
    const encryption = new InMemoryEncryption({ validKey: 'right-key' })
    const app = createChatApp({
      ...chatPorts(new InMemoryChatRepository({})),
      roomManagement: new InMemoryRoomManagement(),
      encryption,
      verification: encryption,
      analytics: new InMemoryAnalytics()
    })
    // The use case asks for a missing backup to be made, so the fake never
    // answers it: the screen is given the answer of the adapter
    app.encryption.verifyDevice = () =>
      Promise.resolve({ ok: false, error: 'backup_not_ready' })
    renderWithTheme(
      <QueryClientProvider client={new QueryClient()}>
        <ChatAppProvider
          value={{ app, accountKey: '@a:localhost', userId: '@a:localhost' }}
        >
          <VerifyDeviceDialog open onClose={() => undefined} />
        </ChatAppProvider>
      </QueryClientProvider>
    )

    await submit('right-key')

    const alert = await screen.findByRole('alert')
    expect(alert.textContent).toBe('security.backupNotReady')
    expect(screen.queryByText('security.failed')).toBeNull()
  })
})
