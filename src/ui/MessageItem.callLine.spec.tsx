/** @jest-environment jsdom */
// A call is one bubble of the conversation (Clément, 2026-11-13): the title
// and status of its six variants, the duration of an answered one, the time,
// and nothing to act on. `t` answers its key; keys to provide in the
// locales: chat.call.incoming, chat.call.incomingVideo, chat.call.outgoing,
// chat.call.outgoingVideo, chat.call.missed, chat.call.canceled.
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
const AT = Date.UTC(2026, 9, 5, 14, 32)

function renderCall(call: NonNullable<Message['call']>, isOwn: boolean): void {
  const message = aMessage({ id: '$c', text: '', isOwn, sentAt: AT, call })
  renderInChatApp(
    <MessageItem
      roomId={ROOM}
      message={message}
      isFirstOfGroup
      isLastOfGroup
    />,
    new InMemoryChatRepository({
      rooms: [aRoom({ id: ROOM })],
      messages: { [ROOM]: [message] }
    })
  )
}

describe('MessageItem, a call', () => {
  it.each([
    ['incoming', false, 'chat.call.incoming', 'chat.call.missed'],
    ['incoming', true, 'chat.call.incomingVideo', 'chat.call.missed'],
    ['outgoing', false, 'chat.call.outgoing', 'chat.call.canceled'],
    ['outgoing', true, 'chat.call.outgoingVideo', 'chat.call.canceled']
  ] as const)(
    'a %s call, video %s, nobody answered: « %s », « %s » (red), the time',
    (direction, isVideo, title, status) => {
      renderCall(
        {
          direction,
          isVideo,
          outcome: direction === 'incoming' ? 'missed' : 'canceled'
        },
        direction === 'outgoing'
      )

      expect(screen.getByText(title)).toBeTruthy()
      expect(screen.getByTestId('call-line-status').textContent).toContain(
        status
      )
      expect(screen.getByText(/2:32/)).toBeTruthy()
      expect(screen.getByTestId('call-line').dataset.own).toBe(
        String(direction === 'outgoing')
      )
    }
  )

  it('an answered call shows its duration, not a status word', () => {
    renderCall(
      {
        direction: 'incoming',
        isVideo: true,
        outcome: 'answered',
        durationMs: 1_008_000
      },
      false
    )

    expect(screen.getByTestId('call-line-status').textContent).toContain(
      '16 min 48 sec'
    )
    expect(screen.queryByText('chat.call.missed')).toBeNull()
  })

  it('has no action: no « … », no reply, no reaction', () => {
    renderCall(
      { direction: 'incoming', isVideo: false, outcome: 'missed' },
      false
    )

    expect(screen.getByTestId('call-line')).toBeTruthy()
    expect(screen.queryAllByRole('button')).toEqual([])
  })
})
