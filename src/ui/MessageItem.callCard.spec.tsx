/** @jest-environment jsdom */
// The call card is the root of the call thread (asked by Clément,
// 2026-11-25; updates D105, D682). In a channel, the message that opens the
// thread of a call is drawn as the card of that call, its thread summary
// still under it. While the call goes on the card says so (incoming for the
// others, outgoing for the caller) and has « Join » (« Rejoindre ») for a
// reader who is not in the call: it joins as the call button of the room
// header does, through the screen before the call. No « Join » for one in
// the call, none once the call is over (« Missed », or the duration).
//
// Shape chosen (the brief's proposal): the root carries `Message.call`, whose
// `outcome` gains 'ongoing'. Wording chosen for the status of a call that
// goes on: « Ongoing » / « En cours » (open question for Clément).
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

jest.mock('react-router', () => ({
  useSearchParams: () => [new URLSearchParams(), () => undefined],
  useNavigate: () => () => undefined
}))

const ROOM = '!standup:twake.app'
const PIERRE = '@pierre:twake.app'

// A type error until `CallLine.outcome` has 'ongoing' (the shape chosen)
const ongoing: NonNullable<Message['call']> = {
  direction: 'incoming',
  isVideo: true,
  outcome: 'ongoing'
}

/** The root of the thread of Pierre's call, with one reply in its thread. */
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
  /** The user joins the call of the room from this device. */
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

    expect(within(card()).getByText('Incoming Video Call')).toBeTruthy()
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

    expect(within(card()).getByText('Outgoing Video Call')).toBeTruthy()
    expect(await screen.findByRole('button', { name: 'Join' })).toBeTruthy()
  })

  it('keeps the summary of its thread under it, which opens the thread', async () => {
    const { onOpenThread } = renderCard(callRoot(ongoing))

    const summary = await screen.findByTestId('thread-card')
    expect(within(summary).getByText(': Can you hear me')).toBeTruthy()
    fireEvent.click(summary)

    expect(onOpenThread).toHaveBeenCalledWith('$root')
  })
})

describe('the card of a call that is over, root of its thread', () => {
  it('is « Missed » for one who never joined, with no « Join »', async () => {
    renderCard(
      callRoot({ direction: 'incoming', isVideo: true, outcome: 'missed' })
    )

    expect(await within(card()).findByText('Incoming Video Call')).toBeTruthy()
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
    expect(within(summary).getByText(': Can you hear me')).toBeTruthy()
  })
})
