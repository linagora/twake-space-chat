/** @jest-environment jsdom */
// The screen of the intent SHARE `io.cozy.mails` (contract C4): Twake Mail
// frames it, the user picks where the e-mail goes, adds a comment, sends.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, screen, waitFor } from '@testing-library/react'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp, type ChatApp } from '@/app/createChatApp'
import { I18nProvider } from '@/app/i18n'
import { type Directory } from '@/application/ports/Directory'
import { type Contact } from '@/domain/contact'
import { parseMailShare } from '@/domain/mailShare'
import { messageLink } from '@/domain/permalink'
import { aRoom } from '@/test/builders'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryDirectory } from '@/test/fakes/InMemoryDirectory'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'
import { renderWithTheme } from '@/test/renderWithTheme'

import { MailShareScreen, type MailShareDone } from './MailShareScreen'
import { ChatAppProvider } from './chatAppContext'

const parsed = parseMailShare({
  subject: 'Quarterly report',
  from: { name: 'Alice Martin', email: 'alice@twake.app' },
  date: '2026-12-10T09:30:00.000Z',
  excerpt: 'The numbers are in.',
  mailUrl: 'https://mail.twake.app/#/mailbox/inbox/42'
})
if (!parsed) throw new Error('the e-mail of the specs is not one')
const SHARE = parsed

const ALICE: Contact = {
  userId: '@alice:twake.app',
  displayName: 'Alice Martin',
  firstName: null,
  lastName: null,
  emails: ['alice@twake.app'],
  phones: [],
  avatarUrl: null
}

const ROOMS = [
  aRoom({ id: '!general:t', name: 'General' }),
  aRoom({ id: '!design:t', name: 'Design team' })
]

interface Options {
  rooms?: typeof ROOMS
  /** What ToM answers to the search of the e-mail of the sender; absent: no ToM. */
  tom?: readonly Contact[]
  /** Prepares the app before the screen reads it. */
  prepare?: (app: ChatApp, repository: InMemoryChatRepository) => void
}

function renderScreen(options: Options = {}): {
  app: ChatApp
  repository: InMemoryChatRepository
  roomManagement: InMemoryRoomManagement
  analytics: InMemoryAnalytics
  onDone: jest.Mock<undefined, [MailShareDone]>
  onCancel: jest.Mock
} {
  const repository = new InMemoryChatRepository({
    rooms: options.rooms ?? ROOMS
  })
  // The fake answers `{ ok: true }`; the adapter gives the id of the event (contract of the port)
  const saveMessage = repository.saveMessage.bind(repository)
  jest.spyOn(repository, 'saveMessage').mockImplementation(async (...args) => {
    const result = await saveMessage(...args)
    return result.ok ? ({ ok: true, eventId: '$sent1' } as never) : result
  })
  const roomManagement = new InMemoryRoomManagement()
  const analytics = new InMemoryAnalytics()
  const directory: Directory | undefined = options.tom
    ? Object.assign(new InMemoryDirectory({}), {
        fetchContacts: () => Promise.resolve(options.tom ?? [])
      })
    : undefined
  const app = createChatApp({
    ...chatPorts(repository),
    roomManagement,
    encryption: new InMemoryEncryption({ validKey: 'k' }),
    verification: new InMemoryEncryption({ validKey: 'k' }),
    analytics,
    ...(directory ? { directory } : {})
  })
  options.prepare?.(app, repository)
  const onDone = jest.fn<undefined, [MailShareDone]>()
  const onCancel = jest.fn()
  renderWithTheme(
    <I18nProvider lang="en">
      <QueryClientProvider client={new QueryClient()}>
        <ChatAppProvider value={{ app, accountKey: 'a', userId: '@me:t' }}>
          <MailShareScreen share={SHARE} onDone={onDone} onCancel={onCancel} />
        </ChatAppProvider>
      </QueryClientProvider>
    </I18nProvider>
  )
  return { app, repository, roomManagement, analytics, onDone, onCancel }
}

const send = (): HTMLElement => screen.getByRole('button', { name: 'Send' })
const pick = async (name: string): Promise<void> => {
  fireEvent.click(await screen.findByRole('radio', { name }))
}

describe('the screen of a shared e-mail', () => {
  it('says which e-mail goes, and focuses its title', async () => {
    renderScreen()

    const title = await screen.findByRole('heading', { name: /chat/i })
    expect(document.activeElement).toBe(title)
    expect(screen.getByText('Quarterly report')).toBeTruthy()
    expect(screen.getByText(/Alice Martin/)).toBeTruthy()
  })

  it('offers the chat with the sender first, when ToM knows their e-mail, then the rooms', async () => {
    renderScreen({ tom: [ALICE] })

    await screen.findByRole('radio', { name: 'General' })

    expect(screen.getAllByRole('radio')[0]).toBe(
      screen.getByRole('radio', { name: /Alice Martin/ })
    )
  })

  it('offers the rooms alone when ToM does not know the sender, or is absent', async () => {
    renderScreen({ tom: [] })

    await screen.findByRole('radio', { name: 'General' })
    expect(screen.queryByRole('radio', { name: /Alice Martin/ })).toBeNull()
  })

  it('searches the rooms by name', async () => {
    renderScreen()
    await screen.findByRole('radio', { name: 'General' })

    fireEvent.change(screen.getByRole('searchbox', { name: /search/i }), {
      target: { value: 'design' }
    })

    expect(
      await screen.findByRole('radio', { name: 'Design team' })
    ).toBeTruthy()
    expect(screen.queryByRole('radio', { name: 'General' })).toBeNull()
  })

  it('says when no room matches the search', async () => {
    renderScreen()
    await screen.findByRole('radio', { name: 'General' })

    fireEvent.change(screen.getByRole('searchbox', { name: /search/i }), {
      target: { value: 'zzz' }
    })

    expect(await screen.findByText('No chat matches.')).toBeTruthy()
  })

  it('says it has no chat yet when the user has none and the sender is unknown', async () => {
    renderScreen({ rooms: [] })

    expect(await screen.findByText(/no chats yet/i)).toBeTruthy()
    expect(send().hasAttribute('disabled')).toBe(true)
  })

  it('shows a status while the rooms load', () => {
    renderScreen({
      prepare: app => {
        jest
          .spyOn(app.rooms, 'fetchRoomList')
          .mockReturnValue(new Promise(() => undefined))
      }
    })

    expect(screen.getByRole('status')).toBeTruthy()
    expect(screen.queryAllByRole('radio')).toHaveLength(0)
  })

  it('says when the rooms cannot be read, and tries again on request', async () => {
    let calls = 0
    renderScreen({
      prepare: app => {
        const read = app.rooms.fetchRoomList
        jest.spyOn(app.rooms, 'fetchRoomList').mockImplementation(() => {
          calls += 1
          return calls === 1 ? Promise.reject(new Error('down')) : read()
        })
      }
    })

    expect(await screen.findByRole('alert')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))

    expect(await screen.findByRole('radio', { name: 'General' })).toBeTruthy()
  })

  it('sends only once a place is chosen', async () => {
    renderScreen()
    await screen.findByRole('radio', { name: 'General' })
    expect(send().hasAttribute('disabled')).toBe(true)

    await pick('General')

    expect(send().hasAttribute('disabled')).toBe(false)
  })

  it('posts the mail in the chosen room with the comment, then gives the permalink to Mail', async () => {
    const { repository, onDone, analytics } = renderScreen()
    await pick('Design team')

    fireEvent.change(screen.getByRole('textbox', { name: /comment/i }), {
      target: { value: 'Can you look at this?' }
    })
    fireEvent.click(send())

    await waitFor(() => {
      expect(onDone).toHaveBeenCalledWith({
        roomId: '!design:t',
        eventId: '$sent1',
        url: messageLink(window.location.origin, '!design:t', '$sent1')
      })
    })
    expect(repository.sentMessages).toHaveLength(1)
    expect(repository.sentMessages[0]?.roomId).toBe('!design:t')
    expect(repository.sentMessages[0]?.text).toMatch(
      /^Can you look at this\?\n\n> /
    )
    expect(repository.sentMessages[0]?.text).toContain(
      '[Open in Mail](https://mail.twake.app/#/mailbox/inbox/42)'
    )
    expect(analytics.events).toContainEqual(
      expect.objectContaining({ name: 'mail_shared', hasComment: true })
    )
  })

  it('posts the quote alone without a comment', async () => {
    const { repository, onDone } = renderScreen()
    await pick('General')

    fireEvent.click(send())

    await waitFor(() => {
      expect(onDone).toHaveBeenCalled()
    })
    expect(repository.sentMessages[0]?.text.startsWith('>')).toBe(true)
  })

  it('posts in the direct chat with the sender, made on the spot', async () => {
    const { roomManagement, repository, onDone } = renderScreen({
      tom: [ALICE]
    })
    await pick('Alice Martin')

    fireEvent.click(send())

    await waitFor(() => {
      expect(onDone).toHaveBeenCalled()
    })
    expect(roomManagement.directWith).toEqual(['@alice:twake.app'])
    expect(repository.sentMessages).toHaveLength(1)
    expect(repository.sentMessages[0]?.roomId).toBe(
      onDone.mock.calls[0]?.[0].roomId
    )
  })

  it('keeps the screen, the comment and the choice when the send fails, and sends again on request', async () => {
    const { repository, onDone, onCancel } = renderScreen()
    await pick('General')
    fireEvent.change(screen.getByRole('textbox', { name: /comment/i }), {
      target: { value: 'hello' }
    })
    repository.failSendingWith('connection_failed')

    fireEvent.click(send())

    expect(await screen.findByRole('alert')).toBeTruthy()
    expect(onDone).not.toHaveBeenCalled()
    expect(onCancel).not.toHaveBeenCalled()
    expect(
      screen.getByRole<HTMLTextAreaElement>('textbox', { name: /comment/i })
        .value
    ).toBe('hello')

    repository.failSendingWith(null)
    fireEvent.click(send())

    await waitFor(() => {
      expect(onDone).toHaveBeenCalledTimes(1)
    })
  })

  it('does not send twice on a second click while it sends', async () => {
    const { repository, onDone } = renderScreen()
    await pick('General')

    fireEvent.click(send())
    fireEvent.click(send())

    await waitFor(() => {
      expect(onDone).toHaveBeenCalledTimes(1)
    })
    expect(repository.sentMessages).toHaveLength(1)
  })

  it('cancels with the button, posting nothing', async () => {
    const { repository, onDone, onCancel, analytics } = renderScreen()
    await pick('General')

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))

    expect(onCancel).toHaveBeenCalledTimes(1)
    expect(onDone).not.toHaveBeenCalled()
    expect(repository.sentMessages).toHaveLength(0)
    expect(analytics.events).toContainEqual(
      expect.objectContaining({ name: 'mail_share_cancelled' })
    )
  })

  it('cancels with Escape, from the keyboard alone', async () => {
    const { onCancel } = renderScreen()
    await screen.findByRole('radio', { name: 'General' })

    act(() => {
      fireEvent.keyDown(document.activeElement ?? document.body, {
        key: 'Escape'
      })
    })

    expect(onCancel).toHaveBeenCalledTimes(1)
  })
})
