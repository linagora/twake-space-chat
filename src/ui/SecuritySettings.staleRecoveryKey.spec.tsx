/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { screen, waitFor } from '@testing-library/react'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp, type ChatApp } from '@/app/createChatApp'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRecoveryVault } from '@/test/fakes/InMemoryRecoveryVault'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'
import { renderWithTheme } from '@/test/renderWithTheme'

import { SecuritySettings } from './SecuritySettings'
import { ChatAppProvider } from './chatAppContext'

jest.mock('./useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key, lang: 'en' })
}))

/*
 * Need of issue #1571: a user copied the « Recovery key » of Settings ›
 * Security (kept by ToM, D14) and pasted it into « Verify this device »: it
 * was refused. Another client had reset the identity, so the key ToM keeps
 * opens nothing. Settings must not offer as valid a key that does not open the
 * secret storage of this account.
 *
 * Observable assumed (product choice): `app.encryption.checkKeptKey()`
 * answers 'matches' | 'stale' | 'unknown' (vault down or no key), null without
 * a vault; the row reads it.
 */

const ACCOUNT = '@a:localhost'
const UNVERIFIED = {
  isDeviceVerified: false,
  hasKeyBackup: true,
  hasSecretStorage: true
}

function setup(vault: InMemoryRecoveryVault): {
  app: ChatApp
  encryption: InMemoryEncryption
} {
  const encryption = new InMemoryEncryption({
    validKey: 'right-key',
    security: UNVERIFIED
  })
  const app = createChatApp({
    ...chatPorts(new InMemoryChatRepository({})),
    roomManagement: new InMemoryRoomManagement(),
    encryption,
    verification: encryption,
    analytics: new InMemoryAnalytics(),
    recoveryVault: vault
  })
  return { app, encryption }
}

function render(app: ChatApp): void {
  renderWithTheme(
    <QueryClientProvider client={new QueryClient()}>
      <ChatAppProvider value={{ app, accountKey: ACCOUNT, userId: ACCOUNT }}>
        <SecuritySettings />
      </ChatAppProvider>
    </QueryClientProvider>
  )
}

describe('the key kept by ToM against the secret storage of the account', () => {
  it('is reported stale when it does not open the secret storage', async () => {
    const { app } = setup(new InMemoryRecoveryVault({ recoveryKey: 'old-key' }))

    expect(await app.encryption.checkKeptKey?.()).toBe('stale')
  })

  it('is reported matching when it opens the secret storage', async () => {
    const { app } = setup(
      new InMemoryRecoveryVault({ recoveryKey: 'right-key' })
    )

    expect(await app.encryption.checkKeptKey?.()).toBe('matches')
  })

  it('is reported unknown when ToM cannot answer', async () => {
    const { app } = setup(new InMemoryRecoveryVault({ isFailing: true }))

    expect(await app.encryption.checkKeptKey?.()).toBe('unknown')
  })
})

describe('SecuritySettings, a recovery key kept by ToM that no longer matches', () => {
  it('says the kept key no longer matches and offers no copy of it', async () => {
    const { app } = setup(new InMemoryRecoveryVault({ recoveryKey: 'old-key' }))
    render(app)

    expect(await screen.findByText('recoveryKey.stale')).toBeTruthy()
    expect(screen.queryByTestId('recovery-key-copy')).toBeNull()
  })

  it('never shows the stale key itself', async () => {
    const { app } = setup(new InMemoryRecoveryVault({ recoveryKey: 'old-key' }))
    render(app)

    await screen.findByText('recoveryKey.stale')
    expect(screen.queryByText(/old-key/)).toBeNull()
  })

  it('still offers to copy a key that matches', async () => {
    const { app } = setup(
      new InMemoryRecoveryVault({ recoveryKey: 'right-key' })
    )
    render(app)

    expect(await screen.findByTestId('recovery-key-copy')).toBeTruthy()
    expect(screen.queryByText('recoveryKey.stale')).toBeNull()
  })

  it('keeps offering the copy when the match cannot be told (benefit of the doubt)', async () => {
    // ToM answers the key but the check cannot run: no false alarm
    const vault = new InMemoryRecoveryVault({ recoveryKey: 'right-key' })
    const { app } = setup(vault)
    app.encryption.checkKeptKey = (): Promise<'unknown'> =>
      Promise.resolve('unknown')
    render(app)

    await waitFor(() => {
      expect(screen.getByTestId('recovery-key-copy')).toBeTruthy()
    })
    expect(screen.queryByText('recoveryKey.stale')).toBeNull()
  })
})
