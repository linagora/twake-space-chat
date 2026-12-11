/** @jest-environment jsdom */
// `/intents`: the page Chat serves for the intent SHARE `io.cozy.mails`
// (contract C4). It is the service side of cozy-interapp (`createService`):
// it reads the data of Twake Mail, shows the screen, and ends the intent with
// `terminate(result)` or `cancel()`. The data are parsed once, here.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, screen, waitFor } from '@testing-library/react'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { I18nProvider } from '@/app/i18n'
import { createChatApp } from '@/app/createChatApp'
import { aRoom } from '@/test/builders'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'
import { renderWithTheme } from '@/test/renderWithTheme'

import { IntentsPage } from './IntentsPage'
import { ChatAppProvider } from './chatAppContext'

const service = {
  getData: jest.fn(),
  terminate: jest.fn(),
  cancel: jest.fn(),
  throw: jest.fn(),
  notifyReadyToUse: jest.fn(),
  resizeClient: jest.fn(),
  onData: jest.fn(() => () => undefined)
}
const createService = jest.fn()

jest.mock('cozy-interapp', () => ({
  __esModule: true,
  default: class {
    createService = (...args: unknown[]): unknown => createService(...args)
  }
}))

const DATA = {
  subject: 'Quarterly report',
  from: { name: 'Alice Martin', email: 'alice@twake.app' },
  date: '2026-12-10T09:30:00.000Z',
  excerpt: 'The numbers are in.',
  mailUrl: 'https://mail.twake.app/#/mailbox/inbox/42'
}

function renderPage(data: unknown): InMemoryChatRepository {
  createService.mockResolvedValue(service)
  service.getData.mockReturnValue(data)
  const repository = new InMemoryChatRepository({
    rooms: [aRoom({ id: '!general:t', name: 'General' })]
  })
  const saveMessage = repository.saveMessage.bind(repository)
  jest.spyOn(repository, 'saveMessage').mockImplementation(async (...args) => {
    const result = await saveMessage(...args)
    return result.ok ? ({ ok: true, eventId: '$sent1' } as never) : result
  })
  const app = createChatApp({
    ...chatPorts(repository),
    roomManagement: new InMemoryRoomManagement(),
    encryption: new InMemoryEncryption({ validKey: 'k' }),
    verification: new InMemoryEncryption({ validKey: 'k' }),
    analytics: new InMemoryAnalytics()
  })
  renderWithTheme(
    <I18nProvider lang="en">
      <QueryClientProvider client={new QueryClient()}>
        <ChatAppProvider value={{ app, accountKey: 'a', userId: '@me:t' }}>
          <IntentsPage />
        </ChatAppProvider>
      </QueryClientProvider>
    </I18nProvider>
  )
  return repository
}

describe('the page of the intent SHARE', () => {
  it('asks cozy-interapp for the service of the intent and shows the mail it was given', async () => {
    renderPage(DATA)

    expect(await screen.findByText('Quarterly report')).toBeTruthy()
    expect(createService).toHaveBeenCalledTimes(1)
  })

  it('ends the intent with the room, the event and the permalink once the mail is sent', async () => {
    renderPage(DATA)
    fireEvent.click(await screen.findByRole('radio', { name: 'General' }))

    fireEvent.click(screen.getByRole('button', { name: 'Send' }))

    await waitFor(() => {
      expect(service.terminate).toHaveBeenCalledWith({
        roomId: '!general:t',
        eventId: '$sent1',
        url: `${window.location.origin}/rooms/!general%3At?event=%24sent1`
      })
    })
    expect(service.cancel).not.toHaveBeenCalled()
  })

  it('cancels the intent with « Cancel »', async () => {
    renderPage(DATA)

    fireEvent.click(await screen.findByRole('button', { name: 'Cancel' }))

    expect(service.cancel).toHaveBeenCalledTimes(1)
    expect(service.terminate).not.toHaveBeenCalled()
  })

  it.each([
    ['nothing', undefined],
    ['another shape', { title: 'x' }],
    ['a mail without e-mail for its sender', { ...DATA, from: { name: 'A' } }],
    ['a link that runs a script', { ...DATA, mailUrl: 'javascript:alert(1)' }]
  ])(
    'says the mail cannot be shared when it gets %s, and lets go',
    async (_name, data) => {
      renderPage(data)

      expect(await screen.findByRole('alert')).toBeTruthy()
      expect(screen.queryByRole('button', { name: 'Send' })).toBeNull()
      fireEvent.click(screen.getByRole('button', { name: 'Close' }))

      expect(service.cancel).toHaveBeenCalledTimes(1)
      expect(service.terminate).not.toHaveBeenCalled()
    }
  )

  it('says so, and lets go, when the service of the intent cannot be made', async () => {
    createService.mockRejectedValue(new Error('no intent'))
    const app = createChatApp({
      ...chatPorts(new InMemoryChatRepository({})),
      roomManagement: new InMemoryRoomManagement(),
      encryption: new InMemoryEncryption({ validKey: 'k' }),
      verification: new InMemoryEncryption({ validKey: 'k' }),
      analytics: new InMemoryAnalytics()
    })

    renderWithTheme(
      <I18nProvider lang="en">
        <QueryClientProvider client={new QueryClient()}>
          <ChatAppProvider value={{ app, accountKey: 'a', userId: '@me:t' }}>
            <IntentsPage />
          </ChatAppProvider>
        </QueryClientProvider>
      </I18nProvider>
    )

    expect(await screen.findByRole('alert')).toBeTruthy()
  })
})
