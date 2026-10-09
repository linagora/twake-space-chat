/** @jest-environment jsdom */
import { fireEvent, screen, waitFor } from '@testing-library/react'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp } from '@/app/createChatApp'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'
import { renderWithTheme } from '@/test/renderWithTheme'

import { AssistantOnboarding } from './AssistantOnboarding'
import { ChatAppProvider } from './chatAppContext'

jest.mock('./useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key, lang: 'en' })
}))

const ROOM = '!assistant:localhost'

describe('AssistantOnboarding', () => {
  it('sends a first request as a message the user types', async () => {
    const chatRepository = new InMemoryChatRepository({})
    const analytics = new InMemoryAnalytics()
    const app = createChatApp({
      ...chatPorts(chatRepository),
      roomManagement: new InMemoryRoomManagement(),
      encryption: new InMemoryEncryption({ validKey: 'k' }),
      verification: new InMemoryEncryption({ validKey: 'k' }),
      analytics
    })
    renderWithTheme(
      <ChatAppProvider
        value={{
          app,
          accountKey: '@alice:localhost',
          userId: '@alice:localhost'
        }}
      >
        <AssistantOnboarding roomId={ROOM} onClick={() => undefined} />
      </ChatAppProvider>
    )

    expect(
      screen.getByRole('group', { name: 'assistant.onboarding.promptsLabel' })
    ).toBeTruthy()
    fireEvent.click(
      screen.getByRole('button', {
        name: 'assistant.onboarding.chip.access'
      })
    )

    await waitFor(() => {
      expect(chatRepository.sentMessages).toMatchObject([
        { roomId: ROOM, text: 'assistant.onboarding.prompt.access' }
      ])
    })
    // No event of its own: a message sent with the pointer
    expect(analytics.events[0]).toMatchObject({
      name: 'message_sent',
      input: 'pointer'
    })
  })
})
