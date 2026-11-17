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

function renderCall(
  call: NonNullable<Message['call']>,
  isOwn: boolean,
  isHighlighted = false
): void {
  const message = aMessage({ id: '$c', text: '', isOwn, sentAt: AT, call })
  renderInChatApp(
    <MessageItem
      roomId={ROOM}
      message={message}
      isFirstOfGroup
      isLastOfGroup
      isHighlighted={isHighlighted}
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

  it.each([
    ['incoming', 'missed', false, 'missed'],
    ['incoming', 'answered', false, 'in'],
    ['outgoing', 'canceled', true, 'out'],
    ['outgoing', 'answered', true, 'out']
  ] as const)(
    'a %s call, %s: its arrow says « %s » (D682)',
    (direction, outcome, isOwn, arrow) => {
      renderCall(
        { direction, isVideo: false, outcome, durationMs: 5000 },
        isOwn
      )

      expect(screen.getByTestId('call-line-arrow').dataset.direction).toBe(
        arrow
      )
    }
  )

  it('has no action: no « … », no reply, no reaction', () => {
    renderCall(
      { direction: 'incoming', isVideo: false, outcome: 'missed' },
      false
    )

    expect(screen.getByTestId('call-line')).toBeTruthy()
    expect(screen.queryAllByRole('button')).toEqual([])
  })

  // The timeline finds a message by `message-<id>`: the read receipt (what
  // is on screen), `?event=` (a jump to it), the arrows of the keyboard
  describe('as a place of the timeline', () => {
    const missed = {
      direction: 'incoming',
      isVideo: false,
      outcome: 'missed'
    } as const

    it('is found by the id of its message', () => {
      renderCall(missed, false)

      expect(document.getElementById('message-$c')).toBeTruthy()
    })

    it('takes the focus of the arrows like any message, never of the tab key', () => {
      renderCall(missed, false)

      const row = document.getElementById('message-$c')
      expect(row?.hasAttribute('data-message')).toBe(true)
      expect(row?.getAttribute('tabindex')).toBe('-1')
    })

    it('shows it was jumped to when highlighted', () => {
      renderCall(missed, false, true)

      expect(
        document.getElementById('message-$c')?.hasAttribute('data-highlighted')
      ).toBe(true)
    })

    it('is not highlighted otherwise', () => {
      renderCall(missed, false)

      expect(
        document.getElementById('message-$c')?.hasAttribute('data-highlighted')
      ).toBe(false)
    })
  })
})
