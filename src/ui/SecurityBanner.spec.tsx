/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, screen } from '@testing-library/react'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp } from '@/app/createChatApp'
import { type UnlockDeviceOutcome } from '@/application/useCases/unlockDevice'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'
import { renderWithTheme } from '@/test/renderWithTheme'

import { SecurityBanner } from './SecurityBanner'
import { ChatAppProvider } from './chatAppContext'

jest.mock('react-router', () => ({ useNavigate: () => () => undefined }))
jest.mock('./useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key, lang: 'en' })
}))

let account = 0

function setup(): { finish: (outcome: UnlockDeviceOutcome) => void } {
  const encryption = new InMemoryEncryption({ validKey: 'k' })
  const base = createChatApp({
    ...chatPorts(new InMemoryChatRepository({})),
    roomManagement: new InMemoryRoomManagement(),
    encryption,
    verification: encryption,
    analytics: new InMemoryAnalytics()
  })
  let finish: (outcome: UnlockDeviceOutcome) => void = () => undefined
  const unlock = new Promise<UnlockDeviceOutcome>(resolve => {
    finish = outcome => {
      // As on a reload: the device turns out verified once the crypto is up
      void encryption.saveDeviceVerification('k')
      resolve(outcome)
    }
  })
  const app = {
    ...base,
    encryption: { ...base.encryption, unlockDevice: () => unlock }
  }
  // One unlock per account and page: a new account per test
  const accountKey = `@a${String(++account)}:localhost`
  renderWithTheme(
    <QueryClientProvider client={new QueryClient()}>
      <ChatAppProvider value={{ app, accountKey, userId: accountKey }}>
        <SecurityBanner />
      </ChatAppProvider>
    </QueryClientProvider>
  )
  return { finish }
}

describe('SecurityBanner', () => {
  beforeEach(() => {
    jest.useFakeTimers()
  })
  afterEach(() => {
    jest.useRealTimers()
  })

  it('shows nothing while a reload unlocks a verified device fast', async () => {
    const { finish } = setup()
    await act(async () => {
      await jest.advanceTimersByTimeAsync(500)
    })
    expect(screen.queryByTestId('unlocking')).toBeNull()
    await act(async () => {
      finish({ status: 'already_verified' })
      await jest.advanceTimersByTimeAsync(2000)
    })
    expect(screen.queryByTestId('unlocking')).toBeNull()
    expect(screen.queryByTestId('security-banner')).toBeNull()
  })

  it('tells the unlock is running once it takes long', async () => {
    setup()
    await act(async () => {
      await jest.advanceTimersByTimeAsync(2000)
    })
    expect(screen.getByTestId('unlocking')).toBeTruthy()
  })
})
