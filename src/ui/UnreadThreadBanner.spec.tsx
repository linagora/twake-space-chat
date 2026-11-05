/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, screen, waitFor } from '@testing-library/react'

import { renderWithTheme } from '@/test/renderWithTheme'

import { UnreadThreadBanner } from './UnreadThreadBanner'

const mockFetch = jest.fn<Promise<string | null>, [string]>()
jest.mock('./useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key })
}))
jest.mock('./chatAppContext', () => ({
  useChatApp: () => ({
    accountKey: 'a',
    app: { threads: { fetchUnreadThread: (id: string) => mockFetch(id) } }
  })
}))

const show = (unread: number, onOpen: (id: string) => void): void => {
  renderWithTheme(
    <QueryClientProvider client={new QueryClient()}>
      <UnreadThreadBanner roomId="!r" unread={unread} onOpen={onOpen} />
    </QueryClientProvider>
  )
}

describe('the banner of an unread thread', () => {
  it('opens the thread that keeps the room unread', async () => {
    mockFetch.mockResolvedValue('$root')
    const onOpen = jest.fn()
    show(2, onOpen)

    fireEvent.click(await screen.findByTestId('unread-thread-open'))

    expect(onOpen).toHaveBeenCalledWith('$root')
  })

  it('stays away when the room is read', () => {
    show(0, jest.fn())

    expect(mockFetch).not.toHaveBeenCalled()
    expect(screen.queryByTestId('unread-thread')).toBeNull()
  })

  it('stays away when only the main timeline is unread', async () => {
    mockFetch.mockResolvedValue(null)
    show(2, jest.fn())

    await waitFor(() => {
      expect(mockFetch).toHaveBeenCalled()
    })
    expect(screen.queryByTestId('unread-thread')).toBeNull()
  })
})
