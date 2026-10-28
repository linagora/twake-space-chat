/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, screen, waitFor } from '@testing-library/react'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp } from '@/app/createChatApp'
import { I18nProvider } from '@/app/i18n'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'
import { renderWithTheme } from '@/test/renderWithTheme'

import { CreateRoomView } from './CreateRoomScreen'
import { ChatAppProvider } from './chatAppContext'

// The frame around the form is not what the test is about
jest.mock('./AppFrame', () => ({ FramedShell: () => null }))
jest.mock('./RoomList', () => ({ RoomList: () => null }))
jest.mock('./SecurityBanner', () => ({ SecurityBanner: () => null }))
jest.mock('react-router', () => ({
  useNavigate: () => () => undefined,
  useLocation: () => ({ pathname: '/new/feed', key: 'default' }),
  useSearchParams: () => [new URLSearchParams()],
  useParams: () => ({})
}))

const app = createChatApp({
  ...chatPorts(new InMemoryChatRepository({})),
  roomManagement: new InMemoryRoomManagement(),
  encryption: new InMemoryEncryption({ validKey: 'k' }),
  verification: new InMemoryEncryption({ validKey: 'k' }),
  analytics: new InMemoryAnalytics()
})

describe('CreateRoomView', () => {
  // The app says what is missing, never the bubble of the browser (QA audit UX-4c)
  it('says « Give it a name. » under an empty name', async () => {
    renderWithTheme(
      <I18nProvider lang="en">
        <QueryClientProvider client={new QueryClient()}>
          <ChatAppProvider value={{ app, accountKey: 'a', userId: '@me:x' }}>
            <CreateRoomView kind="feed" />
          </ChatAppProvider>
        </QueryClientProvider>
      </I18nProvider>
    )
    const form = screen.getByTestId('create-submit').closest('form')
    expect(form?.noValidate).toBe(true)

    fireEvent.click(screen.getByTestId('create-submit'))

    await waitFor(() => {
      expect(screen.getByText('Give it a name.')).toBeTruthy()
    })
    expect(screen.getByTestId('create-name').getAttribute('aria-invalid')).toBe(
      'true'
    )
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('has a « Cancel » button before « Create » (D407)', () => {
    renderWithTheme(
      <I18nProvider lang="en">
        <QueryClientProvider client={new QueryClient()}>
          <ChatAppProvider value={{ app, accountKey: 'a', userId: '@me:x' }}>
            <CreateRoomView kind="feed" />
          </ChatAppProvider>
        </QueryClientProvider>
      </I18nProvider>
    )
    const cancel = screen.getByTestId('create-cancel-button')
    expect(cancel.textContent).toBe('Cancel')
    expect(
      cancel.compareDocumentPosition(screen.getByTestId('create-submit')) &
        Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy()
  })
})
