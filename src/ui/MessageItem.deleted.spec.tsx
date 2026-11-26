/** @jest-environment jsdom */
// Clément, 2026-11-26 (mockup, option A): the bubble of a deleted message
// holds one line, a « ban » icon (decorative), « Message deleted » upright in
// the secondary text colour, and the time beside it. No send or read tick,
// and the accessible name of the message says neither « Sent » nor « Read ».
// The other notices and the quote of a deleted message keep their look.
// A deleted message can stay pinned (the room keeps its id among the pins) and
// can be the root of a thread. It keeps no reaction (`readReactions`, covered
// in readMessages.spec.ts), so no case here shows one.
import { screen, within } from '@testing-library/react'
import { type ComponentProps } from 'react'

import { useTheme } from '@linagora/twake-mui'

import { I18nProvider } from '@/app/i18n'
import { type Message } from '@/domain/message'
import { aMessage, aRoom, aThread } from '@/test/builders'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { renderInChatApp } from '@/test/renderInChatApp'

import { MessageItem } from './MessageItem'
import { type MessageActions } from './useMessageActions'

jest.mock('react-router', () => ({
  useSearchParams: () => [new URLSearchParams(), () => undefined],
  useNavigate: () => () => undefined,
  useLocation: () => ({ pathname: '/' })
}))

const ROOM = '!r'
const DELETED = 'Message deleted'

let secondary = ''
const ReadTheme = (): null => {
  secondary = useTheme().vars.palette.text.secondary
  return null
}

function renderMessage(
  overrides: Partial<Message>,
  props: Partial<ComponentProps<typeof MessageItem>> = {}
): void {
  const message = aMessage({
    id: '$m',
    senderName: 'Alice',
    text: '',
    sentAt: Date.UTC(2025, 2, 14, 10, 31),
    ...overrides
  })
  renderInChatApp(
    <I18nProvider lang="en">
      <ReadTheme />
      <MessageItem
        roomId={ROOM}
        message={message}
        isFirstOfGroup
        isLastOfGroup
        {...props}
      />
    </I18nProvider>,
    new InMemoryChatRepository({
      rooms: [aRoom({ id: ROOM })],
      messages: { [ROOM]: [message] }
    })
  )
}

const deleted = (overrides: Partial<Message> = {}): void => {
  renderMessage({ notice: 'deleted', ...overrides })
}

const notice = (): HTMLElement => screen.getByTestId('notice-deleted')
const words = (): HTMLElement => within(notice()).getByText(DELETED)
const time = (): HTMLElement => screen.getByText(/10:31/)
const icon = (): Element => {
  const icons = notice().querySelectorAll('svg')
  expect(icons).toHaveLength(1)
  return icons[0] as Element
}
const nameOfMessage = (): string =>
  screen.getByRole('article').getAttribute('aria-label') ?? ''

/** Whether the layout puts the two on one line: their closest common box is a
 * flex row, or both flow inline in it. */
function isOnOneLine(a: Element, b: Element): boolean {
  let box = a.parentElement
  while (box && !box.contains(b)) box = box.parentElement
  if (!box) throw new Error('no common box')
  const style = getComputedStyle(box)
  if (style.display.includes('flex'))
    return !style.flexDirection.startsWith('column')
  return [a, b].every(node => {
    let child = node
    while (child.parentElement !== box) child = child.parentElement as Element
    return getComputedStyle(child).display.startsWith('inline')
  })
}

const OWN = [
  ['sent', { isOwn: true, isReadByOthers: false }],
  ['read', { isOwn: true, isReadByOthers: true }]
] as const

describe('the bubble of a deleted message', () => {
  it('draws an icon before « Message deleted », hidden from screen readers', () => {
    deleted()

    const drawn = icon()
    expect(drawn.closest('[aria-hidden="true"]')).not.toBeNull()
    expect(
      drawn.compareDocumentPosition(words()) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy()
    expect(within(notice()).queryByRole('img')).toBeNull()
  })

  it('writes « Message deleted » upright, not in italics', () => {
    deleted()

    expect(getComputedStyle(words()).fontStyle).not.toBe('italic')
  })

  it('writes « Message deleted » in the secondary text colour', () => {
    deleted()

    expect(secondary).not.toBe('')
    expect(getComputedStyle(words()).color).toBe(secondary)
  })

  it.each([
    ['of someone else', { isOwn: false }],
    ['of the user', { isOwn: true }]
  ])('puts the icon, the words and the time %s on one line', (_, who) => {
    deleted(who)

    expect(isOnOneLine(icon(), words())).toBe(true)
    expect(isOnOneLine(words(), time())).toBe(true)
    expect(
      words().compareDocumentPosition(time()) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy()
  })

  it.each(OWN)('shows no tick on an own message once %s', (_, state) => {
    deleted(state)

    expect(time()).toBeTruthy()
    expect(screen.queryByTestId('read-ticks')).toBeNull()
    expect(screen.queryByRole('img', { name: /sent|read/i })).toBeNull()
  })

  it.each(OWN)('is named for a screen reader without « %s »', (_, state) => {
    deleted(state)

    expect(nameOfMessage()).toContain(DELETED)
    expect(nameOfMessage()).toContain('10:31')
    expect(nameOfMessage()).not.toMatch(/\b(sent|read)\b/i)
  })
})

const actions = (overrides: Partial<MessageActions>): MessageActions => ({
  onReply: jest.fn(),
  onCopyLink: jest.fn(),
  onReact: jest.fn(),
  onRetry: jest.fn(),
  onDiscard: jest.fn(),
  isPinned: false,
  save: { isSaved: false, onToggle: jest.fn() },
  ...overrides
})

describe('a deleted message that is pinned, or has a thread', () => {
  it('shows the pin on the line, by the time', () => {
    renderMessage(
      { notice: 'deleted' },
      { actions: actions({ isPinned: true }) }
    )

    const pin = screen.getByRole('img', { name: 'Pinned message' })
    expect(isOnOneLine(words(), pin)).toBe(true)
    expect(isOnOneLine(pin, time())).toBe(true)
    expect(
      pin.compareDocumentPosition(time()) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy()
  })

  it('keeps the thread card under that line', async () => {
    renderMessage(
      { notice: 'deleted', thread: aThread({ threadId: '$m', replyCount: 2 }) },
      { onOpenThread: jest.fn() }
    )

    const card = await screen.findByRole('button', { name: /^2 comments/ })
    expect(isOnOneLine(words(), time())).toBe(true)
    for (const part of [words(), time()]) {
      expect(
        part.compareDocumentPosition(card) & Node.DOCUMENT_POSITION_FOLLOWING
      ).toBeTruthy()
      expect(isOnOneLine(part, card)).toBe(false)
    }
  })
})

describe('what a deleted message does not change', () => {
  it('an unsupported message of the user keeps its italics, its tick, its two lines', () => {
    renderMessage({ notice: 'unsupported', isOwn: true })

    const shown = screen.getByTestId('notice-unsupported')
    const text = within(shown).getByText(/./)
    expect(getComputedStyle(text).fontStyle).toBe('italic')
    expect(shown.querySelector('svg')).toBeNull()
    expect(isOnOneLine(text, time())).toBe(false)
    expect(screen.getByTestId('read-ticks')).toBeTruthy()
    expect(nameOfMessage()).toMatch(/\bsent\b/i)
  })

  it('a message that cannot be read keeps its italics and its tick', () => {
    renderMessage({ undecryptable: 'unknown', isOwn: true })

    const shown = screen.getByTestId('undecryptable')
    const [title] = within(shown).getAllByText(/./)
    expect(getComputedStyle(title as Element).fontStyle).toBe('italic')
    expect(shown.querySelector('svg')).toBeNull()
    expect(screen.getByTestId('read-ticks')).toBeTruthy()
  })

  it('a reply to a deleted message quotes it as before, and keeps its tick', () => {
    renderMessage({
      text: 'Late answer',
      isOwn: true,
      replyTo: {
        messageId: '$gone',
        senderName: 'Bob',
        text: '',
        isDeleted: true
      }
    })

    const quote = screen.getByTestId('message-quote')
    expect(within(quote).getByText(DELETED)).toBeTruthy()
    expect(quote.querySelector('svg')).toBeNull()
    expect(screen.getByTestId('read-ticks')).toBeTruthy()
    expect(nameOfMessage()).toMatch(/\bsent\b/i)
  })
})
