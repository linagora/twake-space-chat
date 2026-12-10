// One suite of behaviours for `ChatRepository`, run against the in-memory fake
// (`npm test`) and against the Matrix adapter on Synapse (`npm run
// test:integration`). A bug from a gap between the two adds a case here.
//
// What the user pins shows in the pins of the room, the last pinned first,
// and the subscribers are told (issue #740). Messages are made through
// `MessageSender`, which has its own suite.
//
// The meetings associated with a room (lot 3 of « Meetings in Chat »,
// Clément, 2026-11-20 and 2026-11-25): a new one goes to the room as its card
// and is associated; a card already in the room is associated without a new
// message; « Share in the room » sends the card again; « Remove » takes it
// out. Here in a room in the clear: the pointer of an encrypted room is the
// adapter's (MatrixRoomMeetings.spec.ts).
import { type ChatRepository } from '@/application/ports/ChatRepository'
import { type MessageSender } from '@/application/ports/MessageSender'
import { type Timelines } from '@/application/ports/Timelines'
import { type AnnouncedMeeting } from '@/domain/meeting'

/** A meeting far ahead, so that it is never ended when the suite runs. */
const MEETING: AnnouncedMeeting = {
  uid: 'uid-contract',
  title: 'Contract review',
  start: '2099-01-05T10:00:00.000Z',
  end: '2099-01-05T11:00:00.000Z',
  allDay: false,
  timeZone: 'Europe/Paris',
  videoConferenceUrl: null,
  url: 'https://twake.test/calendar/events/uid-contract',
  attendees: []
}
const MEETING_TEXT = '📅 Contract review'

export interface ChatRepositorySubject {
  chatRepository: ChatRepository
  messageSender: MessageSender
  timelines: Pick<Timelines, 'fetchRoomMessages' | 'fetchRoomInfo'>
  /** A room the user owns, with no message and no pin yet. */
  roomId: string
  /** Polls `read` until it gives a value: the sync is instant in the fake. */
  settle: <T>(read: () => Promise<T | null | false | undefined>) => Promise<T>
}

export function describeChatRepositoryContract(
  make: () => Promise<ChatRepositorySubject>
): void {
  let subject: ChatRepositorySubject
  let port: ChatRepository

  beforeEach(async () => {
    subject = await make()
    port = subject.chatRepository
  })

  async function sendText(text: string): Promise<string> {
    await subject.messageSender.saveMessage(subject.roomId, text)
    const sent = await subject.settle(async () =>
      (await subject.timelines.fetchRoomMessages(subject.roomId)).find(
        message => message.text === text
      )
    )
    return sent.id
  }

  const pinnedIds = async (): Promise<string[]> =>
    (await port.fetchPins(subject.roomId)).messages.map(message => message.id)

  it('has no pin in a new room, and lets its owner pin', async () => {
    const pins = await port.fetchPins(subject.roomId)

    expect(pins.messages).toEqual([])
    expect(pins.canChange).toBe(true)
  })

  it('pins messages, the last pinned first', async () => {
    const first = await sendText('first pin')
    const second = await sendText('second pin')

    expect(await port.savePinned(subject.roomId, [first], true)).toEqual({
      ok: true
    })
    expect(await port.savePinned(subject.roomId, [second], true)).toEqual({
      ok: true
    })

    await subject.settle(async () => (await pinnedIds()).length === 2)
    expect(await pinnedIds()).toEqual([second, first])
  })

  it('unpins a message and keeps the others', async () => {
    const first = await sendText('stays pinned')
    const second = await sendText('gets unpinned')
    await port.savePinned(subject.roomId, [first, second], true)
    await subject.settle(async () => (await pinnedIds()).length === 2)

    expect(await port.savePinned(subject.roomId, [second], false)).toEqual({
      ok: true
    })

    await subject.settle(async () => (await pinnedIds()).length === 1)
    expect(await pinnedIds()).toEqual([first])
  })

  it('says in the room info that the room has pins, until the last unpin', async () => {
    const hasPins = async (): Promise<boolean> =>
      (await subject.timelines.fetchRoomInfo(subject.roomId))?.hasPins === true
    const id = await sendText('pin for the info')
    expect(await hasPins()).toBe(false)

    await port.savePinned(subject.roomId, [id], true)
    await subject.settle(async () => (await hasPins()) || null)

    await port.savePinned(subject.roomId, [id], false)
    await subject.settle(async () => !(await hasPins()) || null)
    expect(await hasPins()).toBe(false)
  })

  it('tells the subscribers when a message is pinned', async () => {
    const id = await sendText('pin and tell')
    let told = 0
    const stop = port.subscribe(() => {
      told += 1
    })
    try {
      await port.savePinned(subject.roomId, [id], true)
      await subject.settle(() => Promise.resolve(told > 0))
    } finally {
      stop()
    }

    expect(told).toBeGreaterThan(0)
  })

  const meetingTitles = async (): Promise<(string | null)[]> =>
    (await port.fetchRoomMeetings(subject.roomId)).meetings.map(
      entry => entry.meeting?.title ?? null
    )

  /** The cards of meetings in the timeline, by title. */
  const cardTitles = async (): Promise<string[]> =>
    (await subject.timelines.fetchRoomMessages(subject.roomId)).flatMap(
      message => (message.calendarEvent ? [message.calendarEvent.title] : [])
    )

  async function sendCard(): Promise<string> {
    await subject.messageSender.saveMessage(subject.roomId, MEETING_TEXT, {
      meeting: MEETING
    })
    const sent = await subject.settle(async () =>
      (await subject.timelines.fetchRoomMessages(subject.roomId)).find(
        message => message.calendarEvent?.title === MEETING.title
      )
    )
    return sent.id
  }

  /** The one meeting of the room, once associated. */
  async function theMeeting(): Promise<{
    id: string
    meeting: AnnouncedMeeting | null
  }> {
    await subject.settle(async () => (await meetingTitles()).length === 1)
    const [associated] = (await port.fetchRoomMeetings(subject.roomId)).meetings
    if (!associated) throw new Error('No meeting associated')
    return associated
  }

  it('has no meeting in a new room, and lets its owner associate one', async () => {
    const meetings = await port.fetchRoomMeetings(subject.roomId)

    expect(meetings.meetings).toEqual([])
    expect(meetings.canChange).toBe(true)
  })

  it('sends a new meeting to the room as its card, and associates it', async () => {
    expect(
      await port.saveNewRoomMeeting(subject.roomId, MEETING_TEXT, MEETING)
    ).toEqual({ ok: true })

    const associated = await theMeeting()
    expect(associated.meeting).toMatchObject({
      title: MEETING.title,
      start: MEETING.start,
      end: MEETING.end,
      url: MEETING.url
    })
    await subject.settle(async () => (await cardTitles()).length === 1)
    expect(await cardTitles()).toEqual([MEETING.title])
  })

  it('associates a meeting card already in the room, and sends nothing new', async () => {
    const cardId = await sendCard()

    expect(await port.saveRoomMeeting(subject.roomId, cardId)).toEqual({
      ok: true
    })

    await theMeeting()
    expect(await meetingTitles()).toEqual([MEETING.title])
    expect(await cardTitles()).toEqual([MEETING.title])
  })

  it('opens the meetings state to the room without breaking who may change them, twice over', async () => {
    await port.saveMeetingLevel(subject.roomId)
    await port.saveMeetingLevel(subject.roomId)

    expect((await port.fetchRoomMeetings(subject.roomId)).canChange).toBe(true)
  })

  it('removes an associated meeting', async () => {
    await port.saveNewRoomMeeting(subject.roomId, MEETING_TEXT, MEETING)
    const { id } = await theMeeting()

    expect(await port.saveMeetingRemoved(subject.roomId, id)).toEqual({
      ok: true
    })

    await subject.settle(async () => (await meetingTitles()).length === 0)
    expect(await meetingTitles()).toEqual([])
  })

  it('shares an associated meeting again as a new card, still one meeting', async () => {
    await port.saveNewRoomMeeting(subject.roomId, MEETING_TEXT, MEETING)
    const { id } = await theMeeting()
    await subject.settle(async () => (await cardTitles()).length === 1)

    expect(await port.saveMeetingShared(subject.roomId, id)).toEqual({
      ok: true
    })

    await subject.settle(async () => (await cardTitles()).length === 2)
    expect(await cardTitles()).toEqual([MEETING.title, MEETING.title])
    expect(await meetingTitles()).toEqual([MEETING.title])
  })

  it('tells the subscribers when a meeting is associated', async () => {
    let told = 0
    const stop = port.subscribe(() => {
      told += 1
    })
    try {
      await port.saveNewRoomMeeting(subject.roomId, MEETING_TEXT, MEETING)
      await subject.settle(() => Promise.resolve(told > 0))
    } finally {
      stop()
    }

    expect(told).toBeGreaterThan(0)
  })

  // The message a link points at (Clément, 2026-11-26): read with the rights
  // of the reader, null when they cannot read it.
  it('reads the message a link points at: its room, sender, date and text', async () => {
    const id = await sendText('the linked one')

    const linked = await port.fetchLinkedMessage(subject.roomId, id)

    expect(linked).toMatchObject({
      roomId: subject.roomId,
      eventId: id,
      text: 'the linked one',
      isDeleted: false,
      attachment: null
    })
    expect(typeof linked?.roomName).toBe('string')
    expect(linked?.senderId).toMatch(/^@/)
    expect(linked?.senderName).toBeTruthy()
    expect(linked?.sentAt).toBeGreaterThan(0)
  })

  it('says a linked message was deleted, without its text', async () => {
    const id = await sendText('soon deleted')
    expect(
      await subject.messageSender.saveRedaction(subject.roomId, id)
    ).toEqual({ ok: true })

    const linked = await subject.settle(async () => {
      const read = await port.fetchLinkedMessage(subject.roomId, id)
      return read?.isDeleted ? read : null
    })

    expect(linked).toMatchObject({
      roomId: subject.roomId,
      eventId: id,
      text: '',
      isDeleted: true,
      attachment: null
    })
    expect(linked.senderId).toMatch(/^@/)
    expect(linked.sentAt).toBeGreaterThan(0)
  })

  it('reads no linked message the room does not hold', async () => {
    expect(
      await port.fetchLinkedMessage(subject.roomId, '$nowhere-to-be-found')
    ).toBeNull()
  })

  it('reads no linked message of a room the user is not in', async () => {
    const id = await sendText('elsewhere')

    expect(
      await port.fetchLinkedMessage('!not-joined:localhost', id)
    ).toBeNull()
  })

  it('stops telling a listener that unsubscribed', async () => {
    let told = 0
    port.subscribe(() => {
      told += 1
    })()

    await sendText('nobody listens')

    expect(told).toBe(0)
  })
}
