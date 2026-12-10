/** @jest-environment jsdom */
// The card of a call started without ringing (Clément, 2026-12-10): the
// conversation shows who started the call, with « Join » while it goes on,
// for a reader who is not in it, through the screen before the call as the
// card of a call thread root does (D806). Once over: « Call ended », no
// button. Shape assumed: `Message.call` with `isQuiet: true`, outcome
// 'ongoing' or 'ended'; keys `chat.call.startedBy` (name), `chat.call.startedByYou`
// and `chat.call.ended`.
import { fireEvent, screen, waitFor, within } from '@testing-library/react'

import { I18nProvider } from '@/app/i18n'
import { type SupportedLanguage } from '@/app/languages'
import { type Message } from '@/domain/message'
import { aMessage, aRoom } from '@/test/builders'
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

const ROOM = '!dm:twake.app'
const BOB = '@bob:twake.app'

const quiet = (
  outcome: 'ongoing' | 'ended',
  direction: 'incoming' | 'outgoing' = 'incoming'
): NonNullable<Message['call']> => ({
  direction,
  isVideo: true,
  outcome,
  isQuiet: true
})

function renderCard(
  call: NonNullable<Message['call']>,
  {
    lang = 'en',
    isOwn = false
  }: { lang?: SupportedLanguage; isOwn?: boolean } = {}
): { calls: InMemoryCalls } {
  const message = aMessage({
    id: '$quiet',
    senderId: BOB,
    senderName: 'Bob',
    text: '',
    isOwn,
    call
  })
  const calls = new InMemoryCalls()
  calls.members.set(ROOM, [{ userId: BOB, deviceId: 'PHONE' }])
  renderInChatApp(
    <I18nProvider lang={lang}>
      {withToasts(
        <MessageItem
          roomId={ROOM}
          message={message}
          isFirstOfGroup
          isLastOfGroup
        />
      )}
    </I18nProvider>,
    new InMemoryChatRepository({
      rooms: [aRoom({ id: ROOM, name: 'Bob', kind: 'direct' })],
      messages: { [ROOM]: [message] }
    }),
    new InMemoryRoomManagement(),
    {},
    { calls, callMedia: new InMemoryCallMedia() }
  )
  return { calls }
}

const card = (): HTMLElement => screen.getByTestId('call-line')

describe('the card of a call started without ringing', () => {
  it('names who started the call, with « Join » while it goes on', async () => {
    renderCard(quiet('ongoing'))

    expect(within(card()).getByText('Bob started a call')).toBeTruthy()
    expect(within(card()).getByText('Ongoing')).toBeTruthy()
    expect(await screen.findByRole('button', { name: 'Join' })).toBeTruthy()
  })

  it('says « You started a call » on the card of the caller', async () => {
    renderCard(quiet('ongoing', 'outgoing'), { isOwn: true })

    expect(within(card()).getByText('You started a call')).toBeTruthy()
  })

  it('says it in French, with « Rejoindre »', async () => {
    renderCard(quiet('ongoing'), { lang: 'fr' })

    expect(
      await screen.findByRole('button', { name: 'Rejoindre' })
    ).toBeTruthy()
    expect(within(card()).getByText('Bob a lancé un appel')).toBeTruthy()
  })

  it('« Join » opens the screen before the call, which joins the call that goes on', async () => {
    const { calls } = renderCard(quiet('ongoing'))

    fireEvent.click(await screen.findByRole('button', { name: 'Join' }))
    const before = await screen.findByRole('dialog')
    fireEvent.click(
      within(before).getByRole('button', { name: /^Join the call/ })
    )

    await waitFor(() => {
      expect(calls.joined).toMatchObject([{ roomId: ROOM, isRinging: false }])
    })
  })

  it('says « Call ended » once over, with no « Join »', async () => {
    renderCard(quiet('ended'))

    expect(within(card()).getByText('Bob started a call')).toBeTruthy()
    expect(screen.getByTestId('call-line-status').textContent).toBe(
      'Call ended'
    )
    expect(screen.queryByRole('button', { name: 'Join' })).toBeNull()
  })
})
