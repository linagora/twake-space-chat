/** @jest-environment jsdom */
// Clément, 2026-11-20: a user replied to a message in the main timeline but a
// thread would have been better. The « … » menu of the message offers « Move
// to thread » (`chat.moveToThread`, in the section of « Start a thread » and
// « Edit ») on a reply of the user whose quoted message still stands, in the
// conversation (not inside a thread), where the user may post and delete it.
// Anywhere else it is absent, not disabled. Once moved, the window of the
// thread opens; a move that fails says so in a toast. `t` answers its key.
import { act, fireEvent, screen, waitFor } from '@testing-library/react'

import { type ChatApp } from '@/app/createChatApp'
import { type Message } from '@/domain/message'
import { aMessage, aRoom } from '@/test/builders'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { renderInChatApp, stubMediaBrowser } from '@/test/renderInChatApp'
import { withToasts } from '@/test/withToasts'

import { MessageItem } from './MessageItem'
import { type MessageActions } from './useMessageActions'
import en from '../locales/en.json'

jest.mock('react-router', () => ({
  useSearchParams: () => [new URLSearchParams(), () => undefined],
  useNavigate: () => () => undefined
}))
jest.mock('./useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key, lang: 'en' })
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
  inThread = false
}: {
  message?: Message
  given?: MessageActions
  /** Inside the window of a thread: no `onOpenThread`. */
  inThread?: boolean
} = {}): Shown {
  stubMediaBrowser()
  const repository = new InMemoryChatRepository({
    rooms: [aRoom({ id: ROOM })],
    messages: { [ROOM]: [question, message] }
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

/** Opens the « … » menu of the message; its « Copy link » shows it is open. */
async function openMenu(): Promise<void> {
  await act(async () => {
    fireEvent.click(await screen.findByTestId('message-more'), { detail: 1 })
    await Promise.resolve()
  })
  await screen.findByRole('menuitem', { name: 'chat.copyLink' })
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
    expect(at(MOVE)).toBeLessThan(at('chat.copyLink'))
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
    ['a message that answers nothing', { message: aReply({ replyTo: null }) }],
    [
      'a reply whose quoted message was deleted',
      {
        message: aReply({
          replyTo: {
            messageId: '$q',
            senderName: 'Bob',
            senderId: '@bob:t',
            text: '',
            isDeleted: true
          }
        })
      }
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
