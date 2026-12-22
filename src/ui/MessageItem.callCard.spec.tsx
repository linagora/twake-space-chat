/** @jest-environment jsdom */
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'

import { I18nProvider } from '@/app/i18n'
import { type SupportedLanguage } from '@/app/languages'
import { DEFAULT_CALL_CHOICE } from '@/domain/call'
import { type Message } from '@/domain/message'
import { aMessage, aRoom, aThread } from '@/test/builders'
import { InMemoryCallMedia, InMemoryCalls } from '@/test/fakes/InMemoryCalls'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { renderInChatApp } from '@/test/renderInChatApp'
import { withToasts } from '@/test/withToasts'

import { MessageItem } from './MessageItem'
import { saveDisplayPreferences } from './displayPreferences'

jest.mock('react-router', () => ({
  useSearchParams: () => [new URLSearchParams(), () => undefined],
  useNavigate: () => () => undefined
}))

const ROOM = '!standup:twake.app'
const PIERRE = '@pierre:twake.app'

const ongoing: NonNullable<Message['call']> = {
  direction: 'incoming',
  isVideo: true,
  outcome: 'ongoing'
}

const callRoot = (
  call: NonNullable<Message['call']>,
  overrides: Partial<Message> = {}
): Message =>
  aMessage({
    id: '$root',
    senderId: PIERRE,
    senderName: 'Pierre',
    text: 'Meeting started',
    isCallThreadRoot: true,
    sentAt: Date.now() - 60_000,
    call,
    thread: aThread({
      threadId: '$root',
      replyCount: 1,
      lastReply: {
        senderId: PIERRE,
        senderName: 'Pierre',
        text: 'Can you hear me',
        sentAt: Date.now() - 30_000
      }
    }),
    ...overrides
  })

interface Shown {
  calls: InMemoryCalls
  onOpenThread: jest.Mock
  joinCall: () => Promise<void>
}

function renderCard(
  message: Message,
  { lang = 'en' }: { lang?: SupportedLanguage } = {}
): Shown {
  const calls = new InMemoryCalls()
  calls.members.set(ROOM, [{ userId: PIERRE, deviceId: 'PHONE' }])
  const onOpenThread = jest.fn()
  const app = renderInChatApp(
    <I18nProvider lang={lang}>
      {withToasts(
        <MessageItem
          roomId={ROOM}
          message={message}
          isFirstOfGroup
          isLastOfGroup
          onOpenThread={onOpenThread}
        />
      )}
    </I18nProvider>,
    new InMemoryChatRepository({
      rooms: [aRoom({ id: ROOM, name: 'Standup' })],
      messages: { [ROOM]: [message] }
    }),
    new InMemoryRoomManagement(),
    {},
    { calls, callMedia: new InMemoryCallMedia() }
  )
  return {
    calls,
    onOpenThread,
    joinCall: async () => {
      await act(async () => {
        await app.calls.callControls?.join(
          ROOM,
          DEFAULT_CALL_CHOICE,
          false,
          'pointer'
        )
      })
    }
  }
}

const card = (): HTMLElement => screen.getByTestId('call-line')

describe('the card of a call that goes on, root of its thread', () => {
  it('says the call goes on, with « Join » for one who is not in it', async () => {
    renderCard(callRoot(ongoing))

    expect(within(card()).getByText('Incoming video call')).toBeTruthy()
    expect(within(card()).getByText('Ongoing')).toBeTruthy()
    expect(await screen.findByRole('button', { name: 'Join' })).toBeTruthy()
    expect(screen.queryByText('Missed')).toBeNull()
  })

  it('says « Rejoindre » in French', async () => {
    renderCard(callRoot(ongoing), { lang: 'fr' })

    expect(
      await screen.findByRole('button', { name: 'Rejoindre' })
    ).toBeTruthy()
    expect(within(card()).getByText('En cours')).toBeTruthy()
  })

  it('joins the call of the room through the screen before the call, as the button of the header', async () => {
    const { calls } = renderCard(callRoot(ongoing))

    fireEvent.click(await screen.findByRole('button', { name: 'Join' }))
    const before = await screen.findByRole('dialog')
    fireEvent.click(
      within(before).getByRole('button', { name: /^Join the call/ })
    )

    await waitFor(() => {
      expect(calls.joined).toMatchObject([{ roomId: ROOM }])
    })
  })

  it('offers no « Join » once the reader is in the call', async () => {
    const { joinCall } = renderCard(callRoot(ongoing))
    await screen.findByRole('button', { name: 'Join' })

    await joinCall()

    await waitFor(() => {
      expect(screen.queryByRole('button', { name: 'Join' })).toBeNull()
    })
    expect(within(card()).getByText('Ongoing')).toBeTruthy()
  })

  it('offers « Join » to the caller who left a call others are still in, outgoing', async () => {
    renderCard(
      callRoot(
        { ...ongoing, direction: 'outgoing' },
        { isOwn: true, senderId: '@a:localhost' }
      )
    )

    expect(within(card()).getByText('Outgoing video call')).toBeTruthy()
    expect(await screen.findByRole('button', { name: 'Join' })).toBeTruthy()
  })

  it('keeps the summary of its thread under it, which opens the thread', async () => {
    const { onOpenThread } = renderCard(callRoot(ongoing))

    const summary = await screen.findByTestId('thread-card')
    expect(within(summary).getByText('1 comment')).toBeTruthy()
    fireEvent.click(summary)

    expect(onOpenThread).toHaveBeenCalledWith('$root')
  })
})

describe('the card of a call that is over, root of its thread', () => {
  it('is « Missed » for one who never joined, with no « Join »', async () => {
    renderCard(
      callRoot({ direction: 'incoming', isVideo: true, outcome: 'missed' })
    )

    expect(await within(card()).findByText('Incoming video call')).toBeTruthy()
    expect(screen.getByTestId('call-line-status').textContent).toContain(
      'Missed'
    )
    expect(screen.queryByRole('button', { name: 'Join' })).toBeNull()
  })

  it('shows the duration for one who joined it, with no « Join »', async () => {
    renderCard(
      callRoot({
        direction: 'incoming',
        isVideo: true,
        outcome: 'answered',
        durationMs: 1_008_000
      })
    )

    expect(
      (await screen.findByTestId('call-line-status')).textContent
    ).toContain('16 min 48 sec')
    expect(screen.queryByRole('button', { name: 'Join' })).toBeNull()
  })

  it('keeps the summary of its thread under it', async () => {
    renderCard(
      callRoot({ direction: 'incoming', isVideo: true, outcome: 'missed' })
    )

    const summary = await screen.findByTestId('thread-card')
    expect(within(summary).getByText('1 comment')).toBeTruthy()
  })
})

describe('the card of a call the reader started, by the display preference', () => {
  const started: NonNullable<Message['call']> = {
    direction: 'outgoing',
    isVideo: false,
    outcome: 'ongoing',
    isQuiet: true
  }
  const rowOf = (): HTMLElement => {
    const row = card().closest<HTMLElement>('[data-message]')
    if (!row) throw new Error('no message row')
    return row
  }

  it.each([
    ['left', 'flex-start'],
    ['own-right', 'flex-end']
  ] as const)(
    'bubbleAlign %s (%s): « You started a call » stands on its side',
    async (bubbleAlign, side) => {
      saveDisplayPreferences({ bubbleAlign })
      renderCard(
        callRoot(started, {
          senderId: '@me:twake.app',
          senderName: 'Me',
          isOwn: true,
          thread: null
        })
      )

      expect(await screen.findByText('You started a call')).toBeTruthy()
      expect(getComputedStyle(rowOf()).justifyContent).toBe(side)
    }
  )
})
