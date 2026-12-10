/** @jest-environment jsdom */
// Need (Clément, 2026-12-07, accepted design UG1C3sNohy7E9KMyKpDzsh), « All on
// the left » only; bubbles stay as they are:
// 1. a reply shows its recall line ABOVE the header of the message, with the
//    16 px avatar of the quoted author (his initials: the quoted message
//    carries no picture), his name and the text; the line opens the quoted
//    message (the `event` of the address).
// 2. the thread of a root is a button at the text edge: faces of 22 px, the
//    count, « Last reply 10 min ago » (from `thread.lastReply.sentAt`, shown
//    only when there is one), « View thread » for the hover; unread = a dot and
//    a bold label; its name stays the count (+ unread).
import { fireEvent, screen, within } from '@testing-library/react'

import { I18nProvider } from '@/app/i18n'
import { type Message } from '@/domain/message'
import { aMessage, aRoom, aThread } from '@/test/builders'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { renderInChatApp, stubMediaBrowser } from '@/test/renderInChatApp'

import { MessageItem } from './MessageItem'
import { saveDisplayPreferences } from './displayPreferences'
import { type MessageActions } from './useMessageActions'

const setSearchParams = jest.fn()
jest.mock('react-router', () => ({
  useSearchParams: () => [new URLSearchParams(), setSearchParams],
  useNavigate: () => () => undefined
}))

// The picture of an mxc address, as the media worker would serve it
jest.mock('./useMediaUrl', () => ({
  useMediaUrl: (mxc: string | null) =>
    mxc === 'mxc://server/bob-picture' ? 'blob:bob-picture' : null
}))

const ROOM = '!r'
const TEN_MINUTES = 10 * 60_000

const actions = (): MessageActions => ({
  onReply: jest.fn(),
  onCopyLink: jest.fn(),
  onReact: jest.fn(),
  onRetry: jest.fn(),
  onDiscard: jest.fn(),
  isPinned: false,
  save: { isSaved: false, onToggle: jest.fn() }
})

function renderMessage(
  overrides: Partial<Message>,
  isAllLeft: boolean
): jest.Mock {
  stubMediaBrowser()
  saveDisplayPreferences({ bubbleAlign: isAllLeft ? 'left' : 'own-right' })
  const onOpenThread = jest.fn()
  const message = aMessage({ id: '$m', text: 'Count me in', ...overrides })
  renderInChatApp(
    <I18nProvider lang="en">
      <MessageItem
        roomId={ROOM}
        message={message}
        isFirstOfGroup
        isLastOfGroup
        actions={actions()}
        onOpenThread={onOpenThread}
      />
    </I18nProvider>,
    new InMemoryChatRepository({
      rooms: [aRoom({ id: ROOM })],
      messages: { [ROOM]: [message] }
    })
  )
  return onOpenThread
}

const before = (a: Element, b: Element): boolean =>
  (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0
const reply = (): Partial<Message> => ({
  replyTo: {
    messageId: '$q',
    senderName: 'Bob',
    senderId: '@bob:t',
    text: 'Who brings the cake?'
  }
})
const root = (
  thread: Parameters<typeof aThread>[0] = {}
): Partial<Message> => ({
  thread: aThread({
    threadId: '$m',
    replyCount: 3,
    lastReply: {
      senderId: '@a:t',
      senderName: 'A',
      text: 'ok',
      sentAt: Date.now() - TEN_MINUTES
    },
    ...thread
  })
})

describe('a reply in « All on the left »', () => {
  it('shows its recall line above the name and the time', async () => {
    renderMessage(reply(), true)
    const header = await screen.findByTestId('message-header')
    expect(before(screen.getByTestId('message-quote'), header)).toBe(true)
  })

  it('shows a 16 px avatar of the quoted author in the line', async () => {
    renderMessage(reply(), true)
    const quote = await screen.findByTestId('message-quote')
    const avatar = [...quote.querySelectorAll<HTMLElement>('*')].find(
      node => getComputedStyle(node).width === '16px'
    )
    expect(avatar).toBeTruthy()
    expect(avatar?.getAttribute('aria-hidden') ?? 'true').toBe('true')
  })

  it('shows the picture of the quoted author, not his initials, when he has one', async () => {
    renderMessage(
      {
        replyTo: {
          messageId: '$q',
          senderName: 'Bob',
          senderId: '@bob:t',
          senderAvatarUrl: 'mxc://server/bob-picture',
          text: 'Who brings the cake?'
        }
      },
      true
    )
    const quote = await screen.findByTestId('message-quote')
    // The avatar is decorative (aria-hidden, alt ""): no role to ask for, the
    // name beside it says who
    expect(quote.querySelector('img')?.getAttribute('src')).toBe(
      'blob:bob-picture'
    )
    expect(within(quote).queryByText('B')).toBeNull()
  })

  it('goes to the quoted message on a press on the line', async () => {
    renderMessage(reply(), true)
    fireEvent.click(
      await screen.findByRole('button', { name: /Bob.*Who brings the cake/ })
    )
    const update = (
      setSearchParams.mock.calls.at(-1) as unknown[] | undefined
    )?.[0] as ((p: URLSearchParams) => URLSearchParams) | undefined
    expect(update?.(new URLSearchParams()).get('event')).toBe('$q')
  })
})

describe('a reply with bubbles', () => {
  it('shows no connector and no avatar of the quoted author', async () => {
    renderMessage(reply(), false)
    const quote = await screen.findByTestId('message-quote')
    expect(screen.queryByTestId('reply-connector')).toBeNull()
    expect(
      [...quote.querySelectorAll<HTMLElement>('*')].some(
        node => getComputedStyle(node).width === '16px'
      )
    ).toBe(false)
  })
})

describe('the thread of a root in « All on the left »', () => {
  it('is a button named by its count, that opens the thread', async () => {
    const onOpenThread = renderMessage(root(), true)
    fireEvent.click(await screen.findByRole('button', { name: '3 comments' }))
    expect(onOpenThread).toHaveBeenCalledWith('$m')
  })

  it('says when the last reply came', async () => {
    renderMessage(root(), true)
    const card = await screen.findByTestId('thread-card')
    expect(within(card).getByText(/Last reply.*10 min/)).toBeTruthy()
  })

  it('says nothing of a last reply when there is none', async () => {
    renderMessage(root({ lastReply: null }), true)
    const card = await screen.findByTestId('thread-card')
    expect(card.textContent).not.toMatch(/Last reply/)
  })

  it('has « View thread » for the hover, not read as part of its name', async () => {
    renderMessage(root(), true)
    const card = await screen.findByTestId('thread-card')
    expect(within(card).getByText('View thread')).toBeTruthy()
    expect(screen.getByRole('button', { name: '3 comments' })).toBeTruthy()
  })

  it('draws its faces 22 px, as rounded squares', async () => {
    renderMessage(root(), true)
    const card = await screen.findByTestId('thread-card')
    for (const face of within(card).getAllByTestId('thread-replier')) {
      const disc = face.firstElementChild
      if (!disc) throw new Error('no face')
      const style = getComputedStyle(disc)
      expect(style.width).toBe('22px')
      expect(style.height).toBe('22px')
      expect(style.borderRadius).not.toBe('50%')
    }
  })

  it('says unread with a dot, a bold count and the words', async () => {
    renderMessage(root({ unread: { unreadCount: 2, mentionCount: 0 } }), true)
    const card = await screen.findByTestId('thread-card')
    expect(
      screen.getByRole('button', { name: /^3 comments\b.*2 unread messages$/ })
    ).toBeTruthy()
    expect(within(card).getByTestId('thread-unread-dot')).toBeTruthy()
    expect(
      Number(getComputedStyle(within(card).getByText('3 comments')).fontWeight)
    ).toBeGreaterThanOrEqual(600)
  })
})

describe('the thread of a root with bubbles', () => {
  it('is the row of today: 20 px round faces, no last reply, no hover words', async () => {
    renderMessage(root(), false)
    const card = await screen.findByTestId('thread-card')
    expect(card.textContent).not.toMatch(/Last reply|View thread/)
    for (const face of within(card).getAllByTestId('thread-replier')) {
      const disc = face.firstElementChild
      if (!disc) throw new Error('no face')
      expect(getComputedStyle(disc).width).toBe('20px')
    }
    expect(getComputedStyle(card).borderTop).toMatch(/1px solid/)
  })
})
