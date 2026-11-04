/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, screen } from '@testing-library/react'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp } from '@/app/createChatApp'
import { aMessage } from '@/test/builders'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'
import { renderWithTheme } from '@/test/renderWithTheme'

import { PinnedMessages } from './PinnedMessages'
import { ChatAppProvider } from './chatAppContext'

const mockSetSearchParams = jest.fn()
jest.mock('react-router', () => ({
  useSearchParams: () => [new URLSearchParams(), mockSetSearchParams]
}))
jest.mock('./useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key, lang: 'en' })
}))

function setup(pinned: string[]): { onShown: jest.Mock } {
  const repository = new InMemoryChatRepository({
    messages: {
      '!r': [
        aMessage({ id: '$one', text: 'Pinned text', senderName: 'Bob' }),
        aMessage({
          id: '$file',
          text: 'caption',
          attachment: { name: 'photo.png' } as never
        })
      ]
    }
  })
  repository.pinnedIds.set('!r', pinned)
  const app = createChatApp({
    ...chatPorts(repository),
    roomManagement: new InMemoryRoomManagement(),
    encryption: new InMemoryEncryption({ validKey: 'k' }),
    verification: new InMemoryEncryption({ validKey: 'k' }),
    analytics: new InMemoryAnalytics()
  })
  const onShown = jest.fn()
  renderWithTheme(
    <QueryClientProvider client={new QueryClient()}>
      <ChatAppProvider
        value={{ app, accountKey: '@a:localhost', userId: '@a:localhost' }}
      >
        <PinnedMessages roomId="!r" onShown={onShown} />
      </ChatAppProvider>
    </QueryClientProvider>
  )
  return { onShown }
}

describe('PinnedMessages', () => {
  it('lets a row fill its card on hover, cut by the corners', async () => {
    setup(['$one'])

    const list = await screen.findByTestId('pinned-messages')
    const row = list.querySelector<HTMLElement>('.MuiListItemButton-root')
    const card = list.parentElement
    if (!row || !card) throw new Error('no row')

    // Nothing between the row and the edge of the card
    expect(getComputedStyle(card).paddingLeft).toBe('0px')
    expect(getComputedStyle(card).paddingRight).toBe('0px')
    expect(getComputedStyle(card).paddingBottom).toBe('0px')
    expect(getComputedStyle(card).overflow).toBe('hidden')
    expect(getComputedStyle(list).paddingBottom).toBe('0px')
    // The text keeps its margin, inside the row
    expect(getComputedStyle(row).paddingLeft).toBe('16px')
    expect(getComputedStyle(row).paddingRight).toBe('16px')
  })

  it('keeps a long text on one line, and names a file by its name', async () => {
    setup(['$one', '$file'])

    const text = await screen.findByText('Pinned text')
    expect(text.closest('.MuiTypography-noWrap')).not.toBeNull()
    expect(screen.getByText('photo.png')).toBeTruthy()
    expect(screen.queryByText('caption')).toBeNull()
  })

  it('shows the message pressed, and gives way to the conversation', async () => {
    const { onShown } = setup(['$one'])

    fireEvent.click(await screen.findByText('Pinned text'))

    expect(mockSetSearchParams).toHaveBeenCalledWith({ event: '$one' })
    expect(onShown).toHaveBeenCalled()
  })
})
