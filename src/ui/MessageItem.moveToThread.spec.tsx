/** @jest-environment jsdom */
// Clément, 2026-11-20: a user replied to a message in the main timeline but a
// thread would have been better. The « … » menu of the message offers « Move
// to thread » (`chat.moveToThread`, in the section of « Start a thread » and
// « Edit ») on a reply of the user whose quoted message still stands, in the
// conversation (not inside a thread), where the user may post and delete it.
// Anywhere else it is absent, not disabled. Once moved, the window of the
// thread opens; a move that fails says so in a toast. `t` answers its key,
// followed by the values it was given.
//
// Widened by Clément, 2026-11-25 (« Oui je pense » to « any of your
// messages, choosing the thread »): offered on any message of the user. A
// reply whose quoted message still stands moves at once, as before; any
// other message opens the dialog « Move to thread » listing the threads of
// the room, most recently active first, the one rooted on the message itself
// left out; the thread chosen gets the message and opens.
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'

import { type ChatApp } from '@/app/createChatApp'
import { type Message } from '@/domain/message'
import { type ThreadSummary } from '@/domain/thread'
import { aMessage, aRoom, aThread } from '@/test/builders'
import { hoverOn } from '@/test/engageMessage'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { renderInChatApp, stubMediaBrowser } from '@/test/renderInChatApp'
import { withToasts } from '@/test/withToasts'

import { MessageItem } from './MessageItem'
import { type MessageActions } from './useMessageActions'
import en from '../locales/en.json'

jest.mock('react-router', () => ({
  useSearchParams: () => [new URLSearchParams(), () => undefined],
  useNavigate: () => () => undefined,
  useLocation: () => ({ pathname: '/rooms/x', search: '' })
}))
jest.mock('./useI18n', () => ({
  useI18n: () => ({
    t: (key: string, options?: Record<string, unknown>) =>
      [key, ...Object.values(options ?? {}).map(String)].join(' '),
    lang: 'en'
  })
}))

const ROOM = '!r'
const MOVE = 'chat.moveToThread'

const question = aMessage({
  id: '$q',
  senderId: '@bob:t',
  senderName: 'Bob',
  text: 'where do we eat?',
  sentAt: 1
})

/** A reply of the user to the question, sent, in the conversation. */
const aReply = (overrides: Partial<Message> = {}): Message =>
  aMessage({
    id: '$m',
    senderId: '@me:test',
    senderName: 'Me',
    text: 'at noon, downstairs',
    isOwn: true,
    sentAt: 2,
    replyTo: {
      messageId: '$q',
      senderName: 'Bob',
      senderId: '@bob:t',
      text: 'where do we eat?'
    },
    ...overrides
  })

/** What a member who may post and delete their message gets. */
const actions = (overrides: Partial<MessageActions> = {}): MessageActions => ({
  onReply: jest.fn(),
  onDelete: jest.fn(),
  onCopyLink: jest.fn(),
  onReact: jest.fn(),
  onRetry: jest.fn(),
  onDiscard: jest.fn(),
  isPinned: false,
  save: { isSaved: false, onToggle: jest.fn() },
  ...overrides
})

interface Shown {
  repository: InMemoryChatRepository
  onOpenThread: jest.Mock
  app: ChatApp
}

function renderReply({
  message = aReply(),
  given = actions(),
  inThread = false,
  threads = [],
  roots = []
}: {
  message?: Message
  given?: MessageActions
  /** Inside the window of a thread: no `onOpenThread`. */
  inThread?: boolean
  /** The threads of the room. */
  threads?: readonly ThreadSummary[]
  /** Their root messages, in the conversation. */
  roots?: readonly Message[]
} = {}): Shown {
  stubMediaBrowser()
  const repository = new InMemoryChatRepository({
    rooms: [aRoom({ id: ROOM })],
    // A joined room always has its info: the view of the room reads it
    infos: [
      {
        roomId: ROOM,
        name: 'Lunch',
        avatarUrl: null,
        memberCount: 3,
        description: null,
        shareAlias: null,
        notificationLevel: 'all'
      }
    ],
    messages: { [ROOM]: [...roots, question, message] },
    threads: { [ROOM]: threads }
  })
  const onOpenThread = jest.fn()
  const app = renderInChatApp(
    withToasts(
      <MessageItem
        roomId={ROOM}
        message={message}
        isFirstOfGroup
        isLastOfGroup
        actions={given}
        onOpenThread={inThread ? undefined : onOpenThread}
      />
    ),
    repository
  )
  return { repository, onOpenThread, app }
}

/** Opens the « … » menu of the message; its « Copy message link » shows it is open. */
async function openMenu(): Promise<void> {
  // The toolbar is mounted for the message the pointer is on
  hoverOn(await screen.findByRole('article'))
  await act(async () => {
    fireEvent.click(await screen.findByTestId('message-more'), { detail: 1 })
    await Promise.resolve()
  })
  await screen.findByRole('menuitem', { name: 'chat.copyMessageLink' })
}

const moveItem = (): HTMLElement | null =>
  screen.queryByRole('menuitem', { name: MOVE })

const menuLabels = (): string[] =>
  screen.getAllByRole('menuitem').map(item => item.textContent)

describe('« Move to thread » in the menu of a message', () => {
  it('is called « Move to thread »', () => {
    expect(en.chat.moveToThread).toBe('Move to thread')
  })

  it('is offered on a reply of the user in the conversation', async () => {
    renderReply()
    await openMenu()

    expect(moveItem()).not.toBeNull()
    expect(screen.getByTestId('message-move-to-thread')).toBe(moveItem())
  })

  it('sits after the answers of the first section, before the links and the saving', async () => {
    renderReply()
    await openMenu()

    const labels = menuLabels()
    const at = (label: string): number =>
      labels.findIndex(text => text.includes(label))
    expect(at(MOVE)).toBeGreaterThan(at('chat.reply'))
    expect(at(MOVE)).toBeLessThan(at('chat.copyMessageLink'))
  })

  it('opens the window of the thread the reply moved to, the original gone from the conversation', async () => {
    const { repository, onOpenThread } = renderReply()
    await openMenu()

    fireEvent.click(screen.getByRole('menuitem', { name: MOVE }))

    await waitFor(() => {
      expect(onOpenThread).toHaveBeenCalledWith('$q')
    })
    const thread = await repository.fetchThreadMessages(ROOM, '$q')
    expect(thread?.map(message => message.text)).toContain(
      'at noon, downstairs'
    )
    expect(
      (await repository.fetchRoomMessages(ROOM)).find(m => m.id === '$m')
        ?.notice
    ).toBe('deleted')
  })

  it('says in a toast that the move failed, opens no thread and keeps the reply', async () => {
    const { repository, onOpenThread } = renderReply()
    repository.failSendingWith('request_failed')
    await openMenu()

    fireEvent.click(screen.getByRole('menuitem', { name: MOVE }))

    expect((await screen.findByRole('alert')).textContent).toContain(
      'chat.moveToThreadFailed'
    )
    expect(onOpenThread).not.toHaveBeenCalled()
    expect(
      (await repository.fetchRoomMessages(ROOM)).find(m => m.id === '$m')
        ?.notice
    ).toBeNull()
  })

  it('says « Moved to the thread, but the original could not be deleted. » when the original stays', () => {
    expect(en.chat.moveToThreadOriginalKept).toBe(
      'Moved to the thread, but the original could not be deleted.'
    )
  })

  it('opens the thread of the copy and says the original stays when it could not be deleted', async () => {
    const { repository, onOpenThread } = renderReply()
    repository.failRedactingWith('request_failed')
    await openMenu()

    fireEvent.click(screen.getByRole('menuitem', { name: MOVE }))

    expect((await screen.findByRole('alert')).textContent).toContain(
      'chat.moveToThreadOriginalKept'
    )
    expect(onOpenThread).toHaveBeenCalledWith('$q')
    const thread = await repository.fetchThreadMessages(ROOM, '$q')
    expect(thread?.map(message => message.text)).toContain(
      'at noon, downstairs'
    )
  })

  it('counts a move picked with the pointer as made with the pointer', async () => {
    const { app } = renderReply()
    const move = jest.spyOn(app.messages, 'moveToThread')
    await openMenu()

    fireEvent.click(screen.getByRole('menuitem', { name: MOVE }), {
      detail: 1
    })

    await waitFor(() => {
      expect(move).toHaveBeenCalledWith(ROOM, '$m', 'pointer')
    })
  })

  it('counts a move picked with Enter as made with the keyboard', async () => {
    const { app } = renderReply()
    const move = jest.spyOn(app.messages, 'moveToThread')
    await openMenu()

    const item = screen.getByRole('menuitem', { name: MOVE })
    item.focus()
    fireEvent.keyDown(item, { key: 'Enter' })

    await waitFor(() => {
      expect(move).toHaveBeenCalledWith(ROOM, '$m', 'keyboard')
    })
  })

  it('is absent, and the message still shows, where the message takes no action at all', async () => {
    stubMediaBrowser()
    const message = aReply()
    renderInChatApp(
      <MessageItem
        roomId={ROOM}
        message={message}
        isFirstOfGroup
        isLastOfGroup
        onOpenThread={jest.fn()}
      />,
      new InMemoryChatRepository({
        rooms: [aRoom({ id: ROOM })],
        messages: { [ROOM]: [question, message] }
      })
    )

    expect(await screen.findByText('at noon, downstairs')).toBeTruthy()
    expect(screen.queryByTestId('message-more')).toBeNull()
    expect(moveItem()).toBeNull()
    expect(screen.queryByTestId('message-move-to-thread')).toBeNull()
  })

  it.each<[string, Parameters<typeof renderReply>[0]]>([
    ['a message of someone else', { message: aReply({ isOwn: false }) }],
    [
      'a message of someone else that answers nothing',
      { message: aReply({ isOwn: false, replyTo: null }) }
    ],
    ['a message inside the window of a thread', { inThread: true }],
    [
      'a room where the user may not post',
      { given: actions({ onReply: undefined }) }
    ],
    [
      'a message the user may not delete',
      { given: actions({ onDelete: undefined }) }
    ],
    [
      'a message that already has its thread',
      {
        message: aReply({
          thread: {
            threadId: '$m',
            title: 'at noon, downstairs',
            replyCount: 1,
            lastReply: null,
            repliers: [],
            unread: { unreadCount: 0, mentionCount: 0 },
            isParticipating: true
          }
        })
      }
    ]
  ])('is absent for %s', async (_case, setup) => {
    renderReply(setup)
    await openMenu()

    expect(moveItem()).toBeNull()
    expect(screen.queryByTestId('message-move-to-thread')).toBeNull()
  })
})

describe('« Move to thread » of a message that answers nothing: the thread is chosen', () => {
  const TEXT = 'at noon, downstairs'
  /** A message of the user, sent in the conversation, quoting nothing. */
  const plain = aReply({ replyTo: null })
  const tripRoot = aMessage({
    id: '$trip',
    senderId: '@carol:t',
    senderName: 'Carol',
    text: 'trip plan',
    sentAt: 0
  })
  const lunchRoot = aMessage({
    id: '$lunch',
    senderId: '@bob:t',
    senderName: 'Bob',
    text: 'lunch on friday',
    sentAt: 0
  })
  const trip = aThread({
    threadId: '$trip',
    title: 'trip plan',
    replyCount: 3,
    lastReply: {
      senderId: '@dana:t',
      senderName: 'Dana',
      text: 'train at nine',
      sentAt: 50
    }
  })
  const lunch = aThread({
    threadId: '$lunch',
    title: 'lunch on friday',
    replyCount: 1,
    lastReply: {
      senderId: '@dana:t',
      senderName: 'Dana',
      text: 'count me in',
      sentAt: 90
    }
  })

  const renderPlain = (
    overrides: Parameters<typeof renderReply>[0] = {}
  ): Shown =>
    renderReply({
      message: plain,
      threads: [trip, lunch],
      roots: [tripRoot, lunchRoot],
      ...overrides
    })

  /** Clicks « Move to thread » in the menu; the dialog it opens. */
  async function openDialog(): Promise<HTMLElement> {
    await openMenu()
    fireEvent.click(screen.getByRole('menuitem', { name: MOVE }), {
      detail: 1
    })
    return screen.findByRole('dialog', { name: MOVE })
  }

  const options = (dialog: HTMLElement): HTMLElement[] =>
    within(dialog).queryAllByTestId('move-to-thread-option')

  const optionFor = (dialog: HTMLElement, title: string): HTMLElement => {
    const found = options(dialog).find(option =>
      option.textContent.includes(title)
    )
    if (!found) throw new Error(`no option for « ${title} »`)
    return found
  }

  const shownInRoom = async (
    repository: InMemoryChatRepository
  ): Promise<Message | undefined> =>
    (await repository.fetchRoomMessages(ROOM)).find(m => m.id === '$m')

  it('is offered on a message of the user that answers nothing', async () => {
    renderPlain()
    await openMenu()

    expect(moveItem()).not.toBeNull()
  })

  it('opens the dialog « Move to thread » instead of moving at once', async () => {
    const { repository, onOpenThread } = renderPlain()

    const dialog = await openDialog()

    expect(screen.getByTestId('move-to-thread-dialog')).toBe(dialog)
    expect(onOpenThread).not.toHaveBeenCalled()
    expect((await shownInRoom(repository))?.notice).toBeNull()
  })

  it('lists the threads of the room, the most recently active first', async () => {
    renderPlain()

    const dialog = await openDialog()

    await waitFor(() => {
      expect(options(dialog)).toHaveLength(2)
    })
    const [first, second] = options(dialog)
    expect(first?.textContent).toContain('lunch on friday')
    expect(second?.textContent).toContain('trip plan')
  })

  it('shows for each thread its first message, its author and how many replies it has', async () => {
    renderPlain()

    const dialog = await openDialog()

    const option = await waitFor(() => optionFor(dialog, 'trip plan'))
    expect(option.textContent).toContain('Carol')
    expect(option.textContent).toContain('3')
  })

  it('cuts a long thread title on one line, its option still named in full', async () => {
    const long = `${'trip '.repeat(39)}final`
    expect(long).toHaveLength(200)
    renderPlain({
      threads: [aThread({ threadId: '$long', title: long, replyCount: 2 })],
      roots: []
    })

    const dialog = await openDialog()

    const option = await within(dialog).findByRole('button', {
      name: name => name.includes(long)
    })
    expect(option).toBe(options(dialog)[0])
    // One line with an ellipsis: the noWrap text of MUI
    const title = within(option).getByText(long)
    expect(title.closest('.MuiTypography-noWrap')).not.toBeNull()
  })

  // D632: a name with no break (a bridged id, a long German word) never
  // pushes the option wider than the dialog: it wraps anywhere or is cut.
  it('keeps the name of an author with no break inside its option', async () => {
    const author = 'Benachrichtigungseinstellungen'.repeat(4)
    renderPlain({
      threads: [aThread({ threadId: '$long', title: 'trip plan' })],
      roots: [
        aMessage({
          id: '$long',
          senderId: '@bob:t',
          senderName: author,
          text: 'trip plan',
          sentAt: 0
        })
      ]
    })

    const dialog = await openDialog()

    const option = await waitFor(() => optionFor(dialog, author))
    const line = within(option).getByText(content => content.includes(author))
    const style = getComputedStyle(line)
    expect(
      ['anywhere', 'break-word'].includes(style.overflowWrap) ||
        style.textOverflow === 'ellipsis'
    ).toBe(true)
  })

  it('leaves out a thread rooted on the message itself', async () => {
    renderPlain({
      threads: [trip, lunch, aThread({ threadId: '$m', title: TEXT })]
    })

    const dialog = await openDialog()

    await waitFor(() => {
      expect(options(dialog).length).toBeGreaterThan(0)
    })
    expect(options(dialog)).toHaveLength(2)
    expect(options(dialog).map(option => option.textContent)).not.toEqual(
      expect.arrayContaining([expect.stringContaining(TEXT)])
    )
  })

  it('moves the message into the thread chosen, then opens that thread', async () => {
    const { repository, onOpenThread } = renderPlain()
    const dialog = await openDialog()

    fireEvent.click(await waitFor(() => optionFor(dialog, 'trip plan')))

    await waitFor(() => {
      expect(onOpenThread).toHaveBeenCalledWith('$trip')
    })
    const thread = await repository.fetchThreadMessages(ROOM, '$trip')
    expect(thread?.map(message => message.text)).toContain(TEXT)
    expect((await shownInRoom(repository))?.notice).toBe('deleted')
    await waitFor(() => {
      expect(screen.queryByTestId('move-to-thread-dialog')).toBeNull()
    })
  })

  it('says when the room has no thread, and moves nothing', async () => {
    const { repository, onOpenThread } = renderPlain({
      threads: [],
      roots: []
    })

    const dialog = await openDialog()

    // The shared empty state of the app (ds/EmptyState, inline), as the
    // design check of 2026-11-25 asks
    const empty = await within(dialog).findByTestId('move-to-thread-empty')
    expect(empty.textContent).toContain('chat.moveToThreadNoThreads')
    expect(within(empty).getByRole('presentation')).toBeTruthy()
    expect(options(dialog)).toEqual([])
    expect(onOpenThread).not.toHaveBeenCalled()
    expect(repository.redactions).toEqual([])
  })

  it('shows the threads loading until they come', async () => {
    const { repository } = renderPlain()
    jest
      .spyOn(repository, 'fetchRoomThreads')
      .mockReturnValue(new Promise(() => undefined))

    const dialog = await openDialog()

    expect(await within(dialog).findByRole('progressbar')).toBeTruthy()
    expect(options(dialog)).toEqual([])
  })

  it('offers to try again when the threads cannot be read, and lists them once they come', async () => {
    const { repository } = renderPlain()
    const read = jest
      .spyOn(repository, 'fetchRoomThreads')
      .mockRejectedValue(new Error('offline'))

    const dialog = await openDialog()
    const retry = await within(dialog).findByRole(
      'button',
      { name: 'common.retry' },
      { timeout: 12_000 }
    )
    expect(options(dialog)).toEqual([])
    read.mockResolvedValue([trip, lunch])
    fireEvent.click(retry)

    await waitFor(
      () => {
        expect(options(dialog)).toHaveLength(2)
      },
      { timeout: 12_000 }
    )
  }, 30_000)

  // Design check of 2026-11-25: closed as its sibling « Move to space », by
  // the cross of its title (ClosableDialogTitle), with no footer
  it('moves nothing on the close cross of its title, and closes', async () => {
    const { repository, onOpenThread } = renderPlain()
    const dialog = await openDialog()

    fireEvent.click(
      within(dialog).getByRole('button', { name: 'common.close' })
    )

    await waitFor(() => {
      expect(screen.queryByTestId('move-to-thread-dialog')).toBeNull()
    })
    expect(onOpenThread).not.toHaveBeenCalled()
    expect(repository.redactions).toEqual([])
    expect((await shownInRoom(repository))?.notice).toBeNull()
  })

  it('has no « Cancel » footer: the cross of the title closes it', async () => {
    renderPlain()
    const dialog = await openDialog()
    await waitFor(() => optionFor(dialog, 'trip plan'))

    expect(within(dialog).getByTestId('dialog-close')).toBeTruthy()
    expect(
      within(dialog).queryByRole('button', { name: 'common.cancel' })
    ).toBeNull()
  })

  it('moves nothing on a click beside it, and closes', async () => {
    const { repository, onOpenThread } = renderPlain()
    const dialog = await openDialog()
    const beside = dialog.closest('.MuiDialog-container')
    if (!beside) throw new Error('No backdrop')

    fireEvent.mouseDown(beside)
    fireEvent.click(beside)

    await waitFor(() => {
      expect(screen.queryByTestId('move-to-thread-dialog')).toBeNull()
    })
    expect(onOpenThread).not.toHaveBeenCalled()
    expect(repository.redactions).toEqual([])
  })

  it('gives the focus back to the message once closed', async () => {
    renderPlain()
    const dialog = await openDialog()

    fireEvent.click(
      within(dialog).getByRole('button', { name: 'common.close' })
    )

    await waitFor(() => {
      expect(screen.queryByTestId('move-to-thread-dialog')).toBeNull()
    })
    await waitFor(() => {
      expect(document.activeElement).toBe(screen.getByTestId('message-more'))
    })
  })

  it('moves nothing on Escape, and closes', async () => {
    const { repository, onOpenThread } = renderPlain()
    const dialog = await openDialog()

    fireEvent.keyDown(dialog, { key: 'Escape' })

    await waitFor(() => {
      expect(screen.queryByTestId('move-to-thread-dialog')).toBeNull()
    })
    expect(onOpenThread).not.toHaveBeenCalled()
    expect(repository.redactions).toEqual([])
  })

  it('says in a toast that the move failed, opens no thread and keeps the message', async () => {
    const { repository, onOpenThread } = renderPlain()
    const dialog = await openDialog()
    const option = await waitFor(() => optionFor(dialog, 'trip plan'))
    repository.failSendingWith('request_failed')

    fireEvent.click(option)

    expect((await screen.findByRole('alert')).textContent).toContain(
      'chat.moveToThreadFailed'
    )
    expect(onOpenThread).not.toHaveBeenCalled()
    expect((await shownInRoom(repository))?.notice).toBeNull()
  })

  it('opens the thread chosen and says the original stays when it could not be deleted', async () => {
    const { repository, onOpenThread } = renderPlain()
    const dialog = await openDialog()
    const option = await waitFor(() => optionFor(dialog, 'trip plan'))
    repository.failRedactingWith('request_failed')

    fireEvent.click(option)

    expect((await screen.findByRole('alert')).textContent).toContain(
      'chat.moveToThreadOriginalKept'
    )
    expect(onOpenThread).toHaveBeenCalledWith('$trip')
  })

  it('opens the dialog for a reply whose quoted message was deleted', async () => {
    renderPlain({
      message: aReply({
        replyTo: {
          messageId: '$q',
          senderName: 'Bob',
          senderId: '@bob:t',
          text: '',
          isDeleted: true
        }
      })
    })

    expect(await openDialog()).toBeTruthy()
  })

  it('moves a reply whose quoted message stands at once, with no dialog', async () => {
    const { onOpenThread } = renderPlain({ message: aReply() })
    await openMenu()

    fireEvent.click(screen.getByRole('menuitem', { name: MOVE }))

    await waitFor(() => {
      expect(onOpenThread).toHaveBeenCalledWith('$q')
    })
    expect(screen.queryByTestId('move-to-thread-dialog')).toBeNull()
  })

  it.each<[string, Parameters<typeof renderReply>[0]]>([
    ['inside the window of a thread', { inThread: true }],
    [
      'in a room where the user may not post',
      { given: actions({ onReply: undefined }) }
    ],
    [
      'when the user may not delete it',
      { given: actions({ onDelete: undefined }) }
    ]
  ])('is absent %s', async (_case, setup) => {
    renderPlain(setup)
    await openMenu()

    expect(moveItem()).toBeNull()
  })
})
