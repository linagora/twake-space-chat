/** @jest-environment jsdom */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import { StrictMode } from 'react'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp } from '@/app/createChatApp'
import { I18nProvider } from '@/app/i18n'
import { startIntentService } from '@/app/startIntentService'
import { type IntentFetch } from '@/application/ports/IntentFetch'
import { type Contact } from '@/domain/contact'
import { aMessage, aRoom } from '@/test/builders'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryDirectory } from '@/test/fakes/InMemoryDirectory'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'
import { stubMediaBrowser } from '@/test/renderInChatApp'
import { renderWithTheme } from '@/test/renderWithTheme'

import { IntentsPage } from './IntentsPage'
import { ChatAppProvider } from './chatAppContext'

jest.mock('@/app/session', () => ({
  useSession: () => ({ state: { status: 'loading' } })
}))

jest.mock('@/ds/SplashLoader/SplashLoader', () => ({
  SplashLoader: () => null
}))
jest.mock('./FeedbackButton', () => ({ FeedbackButton: () => null }))

const service = {
  getData: jest.fn(),
  getIntent: jest.fn(),
  terminate: jest.fn(),
  cancel: jest.fn(),
  throw: jest.fn(),
  notifyReadyToUse: jest.fn(),
  resizeClient: jest.fn(),
  onData: jest.fn((_listener: (data: unknown) => void) => () => undefined),
  sendResult: jest.fn()
}
const createService = jest.fn()
const readIntent = jest.fn()
const MAIL_SHARE = { action: 'SHARE', type: 'io.cozy.mails' }
const DIRECT_CHAT = { action: 'OPEN', type: 'io.cozy.chat.conversations' }

function useIntent(attributes: { action: string; type: string }): void {
  readIntent.mockResolvedValue({ data: { attributes } })
  service.getIntent.mockReturnValue({ attributes })
}

beforeEach(() => {
  window.history.replaceState(null, '', '/intents?intent=test-intent')
  jest.spyOn(window, 'parent', 'get').mockReturnValue({} as Window)
  useIntent(MAIL_SHARE)
})

afterEach(() => {
  jest.restoreAllMocks()
  window.history.replaceState(null, '', '/')
})

jest.mock('cozy-interapp', () => ({
  __esModule: true,
  default: class {
    constructor(private readonly options: { fetch: IntentFetch }) {}

    async createService(id: string, ...args: unknown[]): Promise<unknown> {
      await this.options.fetch('GET', `/intents/${id}`)
      return createService(id, ...args)
    }
  }
}))

const DATA = {
  subject: 'Quarterly report',
  from: { name: 'Alice Martin', email: 'alice@twake.app' },
  date: '2026-12-10T09:30:00.000Z',
  excerpt: 'The numbers are in.',
  mailUrl: 'https://mail.twake.app/#/mailbox/inbox/42'
}

const PEER = '@bob:t'
const DM = `!dm-${PEER}`

function renderPage(
  data: unknown,
  roomManagement = new InMemoryRoomManagement(),
  contacts: readonly Contact[] = []
): InMemoryChatRepository {
  createService.mockResolvedValue(service)
  service.getData.mockReturnValue(data)
  const repository = new InMemoryChatRepository({
    rooms: [
      aRoom({ id: '!general:t', name: 'General' }),
      aRoom({ id: DM, name: 'Bob', kind: 'direct', directUserId: PEER })
    ],
    infos: [
      {
        roomId: DM,
        name: 'Bob',
        avatarUrl: null,
        memberCount: 2,
        description: null,
        shareAlias: null,
        notificationLevel: 'all'
      }
    ],
    messages: {
      [DM]: [
        aMessage({ senderId: PEER, senderName: 'Bob', text: 'Hello from Bob' })
      ]
    }
  })
  const saveMessage = repository.saveMessage.bind(repository)
  jest.spyOn(repository, 'saveMessage').mockImplementation(async (...args) => {
    const result = await saveMessage(...args)
    return result.ok ? ({ ok: true, eventId: '$sent1' } as never) : result
  })
  const app = createChatApp({
    ...chatPorts(repository),
    roomManagement,
    intentFetch: readIntent,
    directory: Object.assign(new InMemoryDirectory({}), {
      fetchContacts: () => Promise.resolve(contacts)
    }),
    encryption: new InMemoryEncryption({ validKey: 'k' }),
    verification: new InMemoryEncryption({ validKey: 'k' }),
    analytics: new InMemoryAnalytics()
  })
  renderWithTheme(
    <StrictMode>
      <I18nProvider lang="en">
        <QueryClientProvider client={new QueryClient()}>
          <ChatAppProvider value={{ app, accountKey: 'a', userId: '@me:t' }}>
            <IntentsPage />
          </ChatAppProvider>
        </QueryClientProvider>
      </I18nProvider>
    </StrictMode>
  )
  return repository
}

describe('the page of the intent SHARE', () => {
  it('asks cozy-interapp for the service of the intent and shows the mail it was given', async () => {
    renderPage(DATA)

    expect(await screen.findByText('Quarterly report')).toBeTruthy()
    expect(createService).toHaveBeenCalledTimes(1)
    expect(createService).toHaveBeenCalledWith('test-intent', window, {
      requireFrameAncestors: false
    })
    expect(readIntent).toHaveBeenCalledTimes(1)
    expect(readIntent).toHaveBeenCalledWith(
      'GET',
      '/intents/test-intent',
      undefined
    )
    expect(service.notifyReadyToUse).toHaveBeenCalledTimes(1)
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
      intentFetch: readIntent,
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

describe('the direct chat intent', () => {
  beforeEach(() => {
    useIntent(DIRECT_CHAT)
  })

  it.each([
    { userId: PEER },
    { email: 'ROBERT@example.com' },
    { userId: PEER, chatDock: true }
  ])(
    'opens the regular direct conversation and closes it (%j)',
    async target => {
      stubMediaBrowser()
      jest
        .spyOn(HTMLCanvasElement.prototype, 'getContext')
        .mockReturnValue(null)
      Object.assign(performance, {
        clearMarks: () => undefined,
        clearMeasures: () => undefined,
        mark: () => undefined,
        measure: () => ({ duration: 0 }),
        getEntriesByName: () => []
      })
      const roomManagement = new InMemoryRoomManagement()
      renderPage(target, roomManagement, [
        {
          userId: PEER,
          displayName: 'Bob',
          firstName: null,
          lastName: null,
          emails: ['robert@example.com'],
          phones: [],
          avatarUrl: null
        }
      ])

      expect(await screen.findByText('Hello from Bob')).toBeTruthy()
      const composer = await screen.findByTestId('composer-input')
      expect(screen.queryByTestId('room-list')).toBeNull()
      expect(roomManagement.directWith).toEqual([PEER])
      expect(createService).toHaveBeenCalledWith('test-intent', window, {
        requireFrameAncestors: true
      })
      expect(readIntent).toHaveBeenCalledTimes(1)
      expect(service.notifyReadyToUse).toHaveBeenCalledTimes(1)

      if ('chatDock' in target) {
        const minimize = screen.getByTestId('direct-chat-intent-minimize')
        const close = screen.getByTestId('direct-chat-intent-close')
        expect(minimize.compareDocumentPosition(close)).toBe(
          Node.DOCUMENT_POSITION_FOLLOWING
        )
        fireEvent.click(minimize)
        expect(service.sendResult).toHaveBeenLastCalledWith({
          chatDockAction: 'minimize'
        })
        const onData = service.onData.mock.lastCall?.[0]
        act(() => onData?.({ chatDockMinimized: true }))
        expect(composer.closest('.u-hide')).not.toBeNull()
        const restore = screen.getByRole('button', {
          name: 'Restore chat with Bob'
        })
        restore.focus()
        fireEvent.click(restore)
        expect(service.sendResult).toHaveBeenLastCalledWith({
          chatDockAction: 'restore'
        })
        act(() => onData?.({ chatDockMinimized: false }))
        expect(screen.getByTestId('composer-input')).toBe(composer)
        expect(composer.closest('.u-hide')).toBeNull()
        expect(document.activeElement).toBe(
          screen.getByTestId('direct-chat-intent-minimize')
        )
      } else {
        expect(screen.queryByTestId('direct-chat-intent-minimize')).toBeNull()
      }

      fireEvent.click(screen.getByTestId('pane-title-button'))
      expect(await screen.findByTestId('info-panel')).toBeTruthy()
      fireEvent.click(screen.getByTestId('info-back'))

      fireEvent.click(screen.getByTestId('direct-chat-intent-close'))
      expect(service.terminate).toHaveBeenCalledTimes(1)
      expect(screen.queryByText('Hello from Bob')).toBeNull()
      expect(window.location.pathname).toBe('/intents')
    }
  )

  it.each([{ userId: '@me:t' }, { userId: 'bob@example.com' }, { roomId: DM }])(
    'rejects data that does not identify another Matrix user (%j)',
    async data => {
      const roomManagement = new InMemoryRoomManagement()
      renderPage(data, roomManagement)

      expect(await screen.findByRole('alert')).toBeTruthy()
      expect(roomManagement.directWith).toEqual([])
      fireEvent.click(screen.getByTestId('intents-close'))
      expect(service.cancel).toHaveBeenCalledTimes(1)
    }
  )

  it('rejects a direct chat with both target fields before looking up the email', async () => {
    createService.mockResolvedValue(service)
    service.getData.mockReturnValue({
      userId: PEER,
      email: 'robert@example.com'
    })
    const findUserByEmail = jest.fn().mockResolvedValue(PEER)

    await expect(
      startIntentService(readIntent, findUserByEmail)
    ).resolves.toMatchObject({
      kind: 'directChat',
      userId: null
    })
    expect(findUserByEmail).not.toHaveBeenCalled()
  })

  it('times out after 30 seconds and tells a late client that Chat stopped waiting', async () => {
    jest.useFakeTimers()
    try {
      const handshake = Promise.withResolvers<typeof service>()
      createService.mockReturnValue(handshake.promise)
      const intent = startIntentService(readIntent, jest.fn())
      const onTimeout = jest.fn()
      void intent.catch(onTimeout)
      const rejected = expect(intent).rejects.toThrow(
        'Chat intent did not answer'
      )

      await jest.advanceTimersByTimeAsync(29_999)
      expect(createService).toHaveBeenCalledTimes(1)
      expect(onTimeout).not.toHaveBeenCalled()
      expect(service.throw).not.toHaveBeenCalled()
      await jest.advanceTimersByTimeAsync(1)
      await rejected

      handshake.resolve(service)
      await jest.advanceTimersByTimeAsync(0)
      expect(service.throw).toHaveBeenCalledTimes(1)
      expect(service.throw).toHaveBeenCalledWith(
        new Error('Chat stopped waiting for the intent')
      )
      expect(service.getData).not.toHaveBeenCalled()
    } finally {
      jest.useRealTimers()
    }
  })

  it('rejects a different service type after starting the direct-chat handshake', async () => {
    service.getIntent.mockReturnValue({
      attributes: { action: 'SHARE', type: 'io.cozy.mails' }
    })
    const roomManagement = new InMemoryRoomManagement()
    renderPage({ userId: PEER }, roomManagement)

    expect(await screen.findByRole('alert')).toBeTruthy()
    expect(roomManagement.directWith).toEqual([])
    expect(service.cancel).toHaveBeenCalledTimes(1)
  })

  it('rejects an unsupported stack intent before the client handshake', async () => {
    useIntent({ action: 'OPEN', type: 'io.cozy.calendar.events' })
    renderPage({ userId: PEER })

    expect(await screen.findByRole('alert')).toBeTruthy()
    expect(createService).not.toHaveBeenCalled()
  })
})
