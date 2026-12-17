/** @jest-environment jsdom */
import { fireEvent, screen, within } from '@testing-library/react'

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
    t: (key: string, params?: { emoji?: string }) =>
      key === 'chat.react' ? `React with ${String(params?.emoji)}` : key,
    lang: 'en'
  })
}))

const ROOM = '!r'
beforeEach(() => {
  stubMediaBrowser()
})
const EXPECTED = ['💜', '👍', '👎', '😂', '😮', '😢'].map(
  emoji => `React with ${emoji}`
)

const actions = (): MessageActions => ({
  onReply: jest.fn(),
  onCopyLink: jest.fn(),
  onReact: jest.fn(),
  onRetry: jest.fn(),
  onDiscard: jest.fn(),
  isPinned: false,
  save: { isSaved: false, onToggle: jest.fn() }
})

function renderMessage(): void {
  const message = aMessage({ id: '$m', text: 'hello', sentAt: 1 })
  const repository = new InMemoryChatRepository({
    rooms: [aRoom({ id: ROOM })],
    messages: { [ROOM]: [message] }
  })
  renderInChatApp(
    <MessageItem
      roomId={ROOM}
      message={message}
      isFirstOfGroup
      isLastOfGroup
      actions={actions()}
    />,
    repository
  )
  hoverOn(screen.getByRole('article'))
}

const reactionsOf = (row: HTMLElement): string[] =>
  within(row)
    .getAllByRole('button', { name: /^React with / })
    .map(button => button.getAttribute('aria-label') ?? '')

describe('MessageItem, the quick reactions open on the purple heart', () => {
  it('the row shown on hover offers 💜 first, no ❤️, the others in order', () => {
    renderMessage()
    const row = screen.getByRole('toolbar', { name: 'chat.quickReactions' })
    expect(reactionsOf(row)).toEqual(EXPECTED)
  })

  it('the « … » menu of the message offers the same row', () => {
    renderMessage()
    fireEvent.click(screen.getByRole('button', { name: 'chat.actions' }))
    const row = screen.getByRole('toolbar', { name: 'chat.actions' })
    const names = reactionsOf(row)
    expect(names).toEqual(EXPECTED)
    expect(names).not.toContain('React with ❤️')
  })
})
