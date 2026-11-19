/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, screen, waitFor } from '@testing-library/react'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { TomRecoveryVault } from '@/adapters/tom/TomRecoveryVault'
import { createChatApp } from '@/app/createChatApp'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'
import { renderWithTheme } from '@/test/renderWithTheme'

import { SecuritySettings } from './SecuritySettings'
import { ChatAppProvider } from './chatAppContext'

jest.mock('./useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key, lang: 'en' })
}))

// Need of 2026-11-19 (a user of chat-ng): Settings › Security showed a
// « Recovery key » row whose button had nothing to copy. ToM may answer 200
// with blank words (empty or only spaces); such a copy is no key, as a 404 is
// none.
// jsdom has no `Response`: ToM answers 200 with these words
const tomKeeps = (words: string): unknown => ({
  ok: true,
  status: 200,
  json: () => Promise.resolve({ words })
})

function setup(words: string): void {
  global.fetch = jest.fn().mockResolvedValue(tomKeeps(words))
  const encryption = new InMemoryEncryption({ validKey: 'k' })
  const app = createChatApp({
    ...chatPorts(new InMemoryChatRepository({})),
    roomManagement: new InMemoryRoomManagement(),
    encryption,
    verification: encryption,
    analytics: new InMemoryAnalytics(),
    recoveryVault: new TomRecoveryVault('https://tom', () => 'Bearer t')
  })
  renderWithTheme(
    <QueryClientProvider client={new QueryClient()}>
      <ChatAppProvider
        value={{ app, accountKey: '@a:localhost', userId: '@a:localhost' }}
      >
        <SecuritySettings />
      </ChatAppProvider>
    </QueryClientProvider>
  )
}

describe('SecuritySettings, the recovery key kept by ToM', () => {
  const realFetch = global.fetch
  afterEach(() => {
    global.fetch = realFetch
  })

  it('offers to copy the key ToM keeps', async () => {
    setup('EsTc abcd')

    expect(await screen.findByTestId('recovery-key-copy')).toBeTruthy()
  })

  it.each([[''], ['   ']])(
    'shows no « Recovery key » row when ToM answers 200 with the words %j',
    async words => {
      setup(words)

      // ToM was asked and its answer read, then the screen had its turn
      await waitFor(() => {
        expect(global.fetch).toHaveBeenCalled()
      })
      await act(() => new Promise(resolve => setTimeout(resolve, 50)))
      expect(screen.queryByTestId('recovery-key')).toBeNull()
      expect(screen.queryByTestId('recovery-key-copy')).toBeNull()
    }
  )
})
