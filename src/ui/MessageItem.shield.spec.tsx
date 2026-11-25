/** @jest-environment jsdom */
// Issue #1448: in an encrypted room, a message that arrived in the clear, or
// was sent by a device its owner did not sign, looked like any other: a
// homeserver could forge one unseen. The adapter gives such a message a
// `shield` (absent otherwise); its bubble says it in words, read by a screen
// reader too:
// - `not_encrypted`: « Not encrypted » (chat.shield.not_encrypted);
// - `unverified_device`: « Sent from an unverified device »
//   (chat.shield.unverified_device).
// `t` answers its key.
import { screen } from '@testing-library/react'

import { type Message } from '@/domain/message'
import { aMessage, aRoom } from '@/test/builders'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { renderInChatApp } from '@/test/renderInChatApp'

import { MessageItem } from './MessageItem'

jest.mock('react-router', () => ({
  useSearchParams: () => [new URLSearchParams(), () => undefined],
  useNavigate: () => () => undefined
}))
jest.mock('./useI18n', () => ({
  useI18n: () => ({ t: (key: string) => key, lang: 'en' })
}))

const ROOM = '!r'
const MARK = 'message-shield-mark'

function renderMessage(overrides: Partial<Message>): void {
  const message = aMessage({ id: '$m', text: 'the news', ...overrides })
  renderInChatApp(
    <MessageItem
      roomId={ROOM}
      message={message}
      isFirstOfGroup
      isLastOfGroup
    />,
    new InMemoryChatRepository({
      rooms: [aRoom({ id: ROOM, isEncrypted: true })],
      messages: { [ROOM]: [message] }
    })
  )
}

describe('the mark of a message the encryption did not vouch for', () => {
  it.each([
    ['not_encrypted' as const, 'chat.shield.not_encrypted'],
    ['unverified_device' as const, 'chat.shield.unverified_device']
  ])('a message marked %s says it in its bubble', (shield, words) => {
    renderMessage({ shield })

    expect(screen.getByTestId(MARK).textContent).toBe(words)
    expect(screen.getByText('the news')).toBeTruthy()
  })

  it('a message of the user is marked too: another device of theirs may be the one', () => {
    renderMessage({ shield: 'unverified_device', isOwn: true })

    expect(screen.getByTestId(MARK).textContent).toBe(
      'chat.shield.unverified_device'
    )
  })

  it('a message the encryption vouched for says nothing', () => {
    renderMessage({})

    expect(screen.getByText('the news')).toBeTruthy()
    expect(screen.queryByTestId(MARK)).toBeNull()
    expect(screen.queryByText('chat.shield.not_encrypted')).toBeNull()
    expect(screen.queryByText('chat.shield.unverified_device')).toBeNull()
  })

  it('a screen reader hears the mark after the author, before the text', () => {
    renderMessage({ shield: 'not_encrypted', senderName: 'Mallory' })

    expect(
      screen.getByRole('article', {
        name: /^Mallory, chat\.shield\.not_encrypted, the news, /
      })
    ).toBeTruthy()
  })

  it('a screen reader hears nothing of a mark on a message the encryption vouched for', () => {
    renderMessage({ senderName: 'Alice' })

    const bubble = screen.getByRole('article', { name: /^Alice, the news, / })
    expect(bubble.getAttribute('aria-label')).not.toContain('chat.shield')
  })

  it('a forwarded message keeps both marks', () => {
    renderMessage({ shield: 'unverified_device', isForwarded: true })

    expect(screen.getByTestId(MARK).textContent).toBe(
      'chat.shield.unverified_device'
    )
    expect(screen.getByTestId('message-forwarded-mark').textContent).toBe(
      'chat.forwardedMessage'
    )
  })
})
