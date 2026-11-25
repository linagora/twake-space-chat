/** @jest-environment jsdom */
// The card of a thread under its root (D3): how many replies, the last one,
// and a dot, said to a screen reader, while some replies are unread; none
// once they are all read. Used under a message and under the call card.
import { fireEvent, screen } from '@testing-library/react'

import { I18nProvider } from '@/app/i18n'
import { type ThreadSummary } from '@/domain/thread'
import { aThread } from '@/test/builders'
import { renderWithTheme } from '@/test/renderWithTheme'

import { MessageThreadCard } from './MessageThreadCard'

function renderThread(thread: ThreadSummary): jest.Mock {
  const onOpenThread = jest.fn()
  renderWithTheme(
    <I18nProvider lang="en">
      <MessageThreadCard thread={thread} onOpenThread={onOpenThread} />
    </I18nProvider>
  )
  return onOpenThread
}

const replies = (unreadCount: number): ThreadSummary =>
  aThread({
    threadId: '$root',
    replyCount: 3,
    lastReply: {
      senderId: '@marie:twake.app',
      senderName: 'Marie',
      text: 'See you',
      sentAt: Date.now() - 60_000
    },
    unread: { unreadCount, mentionCount: 0 }
  })

describe('the card of a thread under its root', () => {
  it('says how many replies are unread while some are', () => {
    renderThread(replies(2))

    expect(
      screen.getByRole('button', { name: /2 unread messages/ })
    ).toBeTruthy()
  })

  it('says so for a single unread reply', () => {
    renderThread(replies(1))

    expect(
      screen.getByRole('button', { name: /1 unread message/ })
    ).toBeTruthy()
  })

  it('shows its count while its last reply is not known yet', () => {
    renderThread(aThread({ replyCount: 3, lastReply: null }))

    const card = screen.getByRole('button', { name: /3 messages/ })
    expect(card.textContent).not.toContain(':')
  })

  it('says nothing is unread once every reply is read', () => {
    renderThread(replies(0))

    const card = screen.getByRole('button', { name: /3 messages/ })
    expect(card.textContent).not.toMatch(/unread/)
  })

  it('shows the last reply and its author', () => {
    renderThread(replies(0))

    expect(screen.getByText('Marie')).toBeTruthy()
    expect(screen.getByText(': See you')).toBeTruthy()
  })

  it('opens its thread on a press', () => {
    const onOpenThread = renderThread(replies(0))

    fireEvent.click(screen.getByRole('button', { name: /3 messages/ }))

    expect(onOpenThread).toHaveBeenCalledWith('$root')
  })
})
