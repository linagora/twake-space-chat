/** @jest-environment jsdom */
// Bob, 2026-11-09: a status of 100 characters, cut in silence, overflowed
// « Contact info ». Decision: 60 characters at most, the field says so as
// the fields of a poll do (a counter close to the cap, D344).
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, screen, waitFor } from '@testing-library/react'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp } from '@/app/createChatApp'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryPresence } from '@/test/fakes/InMemoryPresence'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'
import { renderWithTheme } from '@/test/renderWithTheme'

import { StatusDialog } from './StatusDialog'
import { ChatAppProvider } from './chatAppContext'

jest.mock('./useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key, lang: 'en' })
}))

function renderDialog(): InMemoryPresence {
  const presence = new InMemoryPresence()
  const app = createChatApp({
    ...chatPorts(new InMemoryChatRepository({})),
    roomManagement: new InMemoryRoomManagement(),
    encryption: new InMemoryEncryption({ validKey: 'k' }),
    verification: new InMemoryEncryption({ validKey: 'k' }),
    analytics: new InMemoryAnalytics(),
    presence
  })
  renderWithTheme(
    <QueryClientProvider client={new QueryClient()}>
      <ChatAppProvider
        value={{ app, accountKey: '@a:localhost', userId: '@a:localhost' }}
      >
        <StatusDialog onClose={() => undefined} />
      </ChatAppProvider>
    </QueryClientProvider>
  )
  return presence
}

const field = (): HTMLElement =>
  screen.getByRole('textbox', { name: 'status.field' })

describe('StatusDialog, a status of 60 characters at most', () => {
  it('the status field takes 60 characters, no more', () => {
    renderDialog()

    expect(field().getAttribute('maxlength')).toBe('60')
  })

  it('close to the cap, the field counts the characters out of 60', () => {
    renderDialog()

    fireEvent.change(field(), { target: { value: 'x'.repeat(45) } })

    expect(screen.getByText('45/60')).not.toBeNull()
  })

  it('a longer status pasted in is saved cut to 60 characters', async () => {
    const presence = renderDialog()

    fireEvent.change(field(), { target: { value: 'M'.repeat(70) } })
    fireEvent.click(screen.getByRole('button', { name: 'status.save' }))

    await waitFor(() => {
      expect(presence.saved).toEqual(['M'.repeat(60)])
    })
  })
})
