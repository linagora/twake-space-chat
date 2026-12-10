/** @jest-environment jsdom */
// Clément, 2026-11-23: the quick reactions (the row on hover and the row at
// the top of the « … » menu) show the user's own: an emoji the user already
// gave on that message is highlighted (pressed), and a click on it takes it
// back (through the same toggle as the pill).
import { fireEvent, screen, within } from '@testing-library/react'

import { type Reaction } from '@/domain/message'
import { aMessage, aRoom } from '@/test/builders'
import { hoverOn } from '@/test/engageMessage'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { renderInChatApp, stubMediaBrowser } from '@/test/renderInChatApp'

import { MessageItem } from './MessageItem'
import { type MessageActions } from './useMessageActions'

jest.mock('react-router', () => ({
  useSearchParams: () => [new URLSearchParams(), () => undefined],
  useNavigate: () => () => undefined
}))
jest.mock('./useI18n', () => ({
  useI18n: () => ({
    // A reaction is named after its emoji, as in English; the other labels are their keys
    t: (key: string, params?: { emoji?: string }) =>
      key === 'chat.react' ? `React with ${String(params?.emoji)}` : key,
    lang: 'en'
  })
}))

const ROOM = '!r'
const ME = '@a:localhost'
const BOB = '@bob:localhost'

beforeEach(() => {
  stubMediaBrowser()
})

const given = (
  key: string,
  ownReactionId: string | null,
  senders: string[]
): Reaction => ({
  key,
  count: senders.length,
  ownReactionId,
  senders: senders.map(userId => ({ userId, name: userId, avatarUrl: null }))
})

function renderMessage(reactions: Reaction[]): MessageActions {
  const actions: MessageActions = {
    onReply: jest.fn(),
    onCopyLink: jest.fn(),
    onReact: jest.fn(),
    onRetry: jest.fn(),
    onDiscard: jest.fn(),
    isPinned: false,
    save: { isSaved: false, onToggle: jest.fn() }
  }
  const message = aMessage({ id: '$m', text: 'hello', sentAt: 1, reactions })
  renderInChatApp(
    <MessageItem
      roomId={ROOM}
      message={message}
      isFirstOfGroup
      isLastOfGroup
      actions={actions}
    />,
    new InMemoryChatRepository({
      rooms: [aRoom({ id: ROOM })],
      messages: { [ROOM]: [message] }
    })
  )
  // The toolbar is mounted for the message the pointer is on
  hoverOn(screen.getByRole('article'))
  return actions
}

const hoverRow = (): HTMLElement =>
  screen.getByRole('toolbar', { name: 'chat.quickReactions' })

const menuRow = (): HTMLElement => {
  fireEvent.click(screen.getByRole('button', { name: 'chat.actions' }))
  return screen.getByRole('toolbar', { name: 'chat.actions' })
}

const pressed = (row: HTMLElement, emoji: string): string | null =>
  within(row)
    .getByRole('button', { name: `React with ${emoji}` })
    .getAttribute('aria-pressed')

describe('MessageItem, the quick reactions show the user’s own', () => {
  it('the row shown on hover highlights the emoji the user gave, not the others', () => {
    renderMessage([given('👍', '$mine', [BOB, ME]), given('😂', null, [BOB])])
    const row = hoverRow()
    expect(pressed(row, '👍')).toBe('true')
    for (const emoji of ['💜', '👎', '😂', '😮', '😢'])
      expect(pressed(row, emoji)).toBe('false')
  })

  it('the row of the « … » menu highlights the emoji the user gave, not the others', () => {
    renderMessage([given('😮', '$mine', [ME])])
    const row = menuRow()
    expect(pressed(row, '😮')).toBe('true')
    for (const emoji of ['💜', '👍', '👎', '😂', '😢'])
      expect(pressed(row, emoji)).toBe('false')
  })

  it('highlights nothing on a message without the user’s reaction', () => {
    renderMessage([given('👍', null, [BOB])])
    for (const emoji of ['💜', '👍', '👎', '😂', '😮', '😢'])
      expect(pressed(hoverRow(), emoji)).toBe('false')
  })

  it('highlights the emoji the user gave in another spelling of it (with U+FE0F)', () => {
    renderMessage([given('💜️', '$mine', [ME])])
    expect(pressed(hoverRow(), '💜')).toBe('true')
  })

  it('a click on the highlighted emoji of the hover row takes it back through the toggle', () => {
    const actions = renderMessage([given('👍', '$mine', [ME])])
    fireEvent.click(
      within(hoverRow()).getByRole('button', { name: 'React with 👍' })
    )
    expect(actions.onReact).toHaveBeenCalledTimes(1)
    expect(actions.onReact).toHaveBeenCalledWith('👍')
  })

  it('a click on the highlighted emoji of the « … » menu takes it back through the toggle', () => {
    const actions = renderMessage([given('😢', '$mine', [ME])])
    fireEvent.click(
      within(menuRow()).getByRole('button', { name: 'React with 😢' })
    )
    expect(actions.onReact).toHaveBeenCalledTimes(1)
    expect(actions.onReact).toHaveBeenCalledWith('😢')
  })
})
