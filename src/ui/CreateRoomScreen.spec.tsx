/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, screen, waitFor } from '@testing-library/react'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp } from '@/app/createChatApp'
import { I18nProvider } from '@/app/i18n'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'
import { renderWithTheme } from '@/test/renderWithTheme'
import { withToasts } from '@/test/withToasts'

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
  it('says « This field cannot be empty. » under an empty name', async () => {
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
      expect(screen.getByText('This field cannot be empty.')).toBeTruthy()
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

// What is left of a new room after its page closed (D374, D488, D636): the
// people who could not be added are said in a toast, an error, which stays
// until closed and can be closed
describe('the toast of a new room whose people could not be added', () => {
  const FAILED =
    'Some people could not be added to “News”. Add them again from the info of the group.'

  async function wait(ms: number): Promise<void> {
    await act(async () => {
      await jest.advanceTimersByTimeAsync(ms)
    })
    await act(async () => {
      await jest.advanceTimersByTimeAsync(0)
    })
  }

  async function createAndFail(): Promise<void> {
    const failing = createChatApp({
      ...chatPorts(new InMemoryChatRepository({})),
      roomManagement: new InMemoryRoomManagement(),
      encryption: new InMemoryEncryption({ validKey: 'k' }),
      verification: new InMemoryEncryption({ validKey: 'k' }),
      analytics: new InMemoryAnalytics()
    })
    failing.rooms.finishNewRoom = () => Promise.reject(new Error('down'))
    renderWithTheme(
      <I18nProvider lang="en">
        <QueryClientProvider client={new QueryClient()}>
          <ChatAppProvider
            value={{ app: failing, accountKey: 'a', userId: '@me:x' }}
          >
            {withToasts(<CreateRoomView kind="feed" />)}
          </ChatAppProvider>
        </QueryClientProvider>
      </I18nProvider>
    )
    fireEvent.change(screen.getByTestId('create-name'), {
      target: { value: 'News' }
    })
    jest.useFakeTimers()
    fireEvent.click(screen.getByTestId('create-submit'))
    await wait(300)
  }

  afterEach(() => {
    jest.useRealTimers()
  })

  it('says so, and stays until closed', async () => {
    await createAndFail()
    expect(screen.queryByText(FAILED)).not.toBe(null)
    await wait(60_000)
    expect(screen.queryByText(FAILED)).not.toBe(null)
  })

  it('its Close button closes it', async () => {
    await createAndFail()
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    await wait(300)
    expect(screen.queryByText(FAILED)).toBe(null)
  })
})
