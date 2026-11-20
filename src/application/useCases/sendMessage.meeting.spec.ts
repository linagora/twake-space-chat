import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { type CreatedMeeting } from '@/domain/meeting'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { chatPorts } from '@/test/fakes/chatPorts'

import { makeSendMessage } from './sendMessage'

const ROOM = '!a'

const setup = (): {
  chatRepository: InMemoryChatRepository
  sendMessage: ReturnType<typeof makeSendMessage>
} => {
  const chatRepository = new InMemoryChatRepository({
    messages: { [ROOM]: [] }
  })
  return {
    chatRepository,
    sendMessage: makeSendMessage({
      ...chatPorts(chatRepository),
      analytics: new InMemoryAnalytics()
    })
  }
}

const MEETING: CreatedMeeting = {
  uid: 'uid-1',
  title: 'Sprint review',
  start: '2026-11-12T09:00:00Z',
  end: '2026-11-12T10:00:00Z',
  allDay: false,
  timeZone: 'Europe/Paris',
  videoConferenceUrl: 'https://meet.twake.test/abc-defg-hij',
  url: 'https://twake.test/calendar/events/uid-1',
  attendees: [
    { email: 'alice@twake.test', name: 'Alice Martin' },
    { email: 'bob@twake.test', name: null }
  ]
}

// D769 (updates D672): « Schedule a meeting » tells the room of the meeting
// created; the room shows it as a card, its text the fallback of the others
describe('sendMessage with a meeting of Calendar', () => {
  it('shows the meeting in the room, with the text as written', async () => {
    const { chatRepository, sendMessage } = setup()

    const result = await sendMessage(ROOM, '📅 Sprint review', {
      input: 'pointer',
      meeting: MEETING
    })

    expect(result).toEqual({ ok: true })
    const [shown] = await chatRepository.fetchRoomMessages(ROOM)
    expect(shown).toMatchObject({
      text: '📅 Sprint review',
      calendarEvent: MEETING
    })
  })

  it('shows no meeting for a normal message', async () => {
    const { chatRepository, sendMessage } = setup()

    await sendMessage(ROOM, 'hello', { input: 'keyboard' })

    const [shown] = await chatRepository.fetchRoomMessages(ROOM)
    expect(shown?.calendarEvent).toBeUndefined()
  })
})
