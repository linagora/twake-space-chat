/** @jest-environment jsdom */
// Clément, 2026-12-15: a custom status carries an emoji, saved as the first
// grapheme of the status_msg (`🏖️ Off`); the 60 characters cap holds for the
// whole string (D624).
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, screen, waitFor } from '@testing-library/react'
import { type ReactNode } from 'react'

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
jest.mock('./lazyPanels', () => ({
  EmojiPickerPanel: ({
    footer,
    onPick
  }: {
    footer?: ReactNode
    onPick: (emoji: string) => void
  }) => (
    <div>
      {['😀', '😎'].map(each => (
        <button
          key={each}
          type="button"
          onClick={() => {
            onPick(each)
          }}
        >
          {each}
        </button>
      ))}
      {footer}
    </div>
  )
}))

const ME = '@a:localhost'

function renderDialog(status?: string): InMemoryPresence {
  const presence = new InMemoryPresence()
  if (status) presence.statuses.set(ME, status)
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
      <ChatAppProvider value={{ app, accountKey: ME, userId: ME }}>
        <StatusDialog onClose={() => undefined} />
      </ChatAppProvider>
    </QueryClientProvider>
  )
  return presence
}

const field = (): HTMLInputElement =>
  screen.getByRole('textbox', { name: 'status.field' })
const emojiButton = (): HTMLElement => screen.getByTestId('status-emoji')
const save = (): void => {
  fireEvent.click(screen.getByRole('button', { name: 'status.save' }))
}

describe('StatusDialog, the emoji of the status', () => {
  it('saves the emoji picked before the text', async () => {
    const presence = renderDialog()

    fireEvent.click(emojiButton())
    fireEvent.click(screen.getByRole('button', { name: '😀' }))
    fireEvent.change(field(), { target: { value: 'Focus' } })
    save()

    await waitFor(() => {
      expect(presence.saved).toEqual(['😀 Focus'])
    })
  })

  it('shows the emoji of the saved status on its button and the text in the field', async () => {
    renderDialog('🏖️ Off')

    await waitFor(() => {
      expect(field().value).toBe('Off')
    })
    expect(emojiButton().textContent).toContain('🏖️')
  })

  it('replaces the emoji by another one, never two', async () => {
    const presence = renderDialog('🏖️ Off')
    await waitFor(() => {
      expect(field().value).toBe('Off')
    })

    fireEvent.click(emojiButton())
    fireEvent.click(screen.getByRole('button', { name: '😎' }))
    expect(emojiButton().textContent).toContain('😎')
    save()

    await waitFor(() => {
      expect(presence.saved).toEqual(['😎 Off'])
    })
  })

  it('removes the emoji and keeps the text', async () => {
    const presence = renderDialog('🏖️ Off')
    await waitFor(() => {
      expect(field().value).toBe('Off')
    })

    fireEvent.click(emojiButton())
    fireEvent.click(screen.getByTestId('status-emoji-remove'))
    expect(emojiButton().textContent).not.toContain('🏖️')
    save()

    await waitFor(() => {
      expect(presence.saved).toEqual(['Off'])
    })
  })

  it('offers no removal while there is no emoji', () => {
    renderDialog()

    fireEvent.click(emojiButton())

    expect(screen.queryByTestId('status-emoji-remove')).toBeNull()
  })

  it('counts the emoji in the 60 characters of the saved status', async () => {
    const presence = renderDialog()

    fireEvent.click(emojiButton())
    fireEvent.click(screen.getByRole('button', { name: '😀' }))
    fireEvent.change(field(), { target: { value: 'x'.repeat(70) } })
    save()

    await waitFor(() => {
      expect(presence.saved).toHaveLength(1)
    })
    expect(presence.saved[0]).toBe(`😀 ${'x'.repeat(57)}`)
    expect(field().getAttribute('maxlength')).toBe('57')
  })
})
