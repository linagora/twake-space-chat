import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { type AnnouncedMeeting } from '@/domain/meeting'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'

import { makeRoomMeetings } from './roomMeetings'

const ROOM = '!room:twake.test'
const OTHER_ROOM = '!other:twake.test'

const meeting = (uid: string, title = `Meeting ${uid}`): AnnouncedMeeting => ({
  uid,
  title,
  start: '2099-01-05T10:00:00Z',
  end: '2099-01-05T11:00:00Z',
  allDay: false,
  timeZone: 'Europe/Paris',
  videoConferenceUrl: null,
  url: null,
  attendees: []
})

const setup = (): {
  repository: InMemoryChatRepository
  analytics: InMemoryAnalytics
  meetings: ReturnType<typeof makeRoomMeetings>
  save: jest.SpyInstance
} => {
  const repository = new InMemoryChatRepository({
    messages: { [ROOM]: [], [OTHER_ROOM]: [] }
  })
  const analytics = new InMemoryAnalytics()
  const save = jest.spyOn(repository, 'saveNewRoomMeeting')
  return {
    repository,
    analytics,
    save,
    meetings: makeRoomMeetings({ chatRepository: repository, analytics })
  }
}

const names = (analytics: InMemoryAnalytics): string[] =>
  analytics.events.map(event => event.name)

const titlesOf = async (
  repository: InMemoryChatRepository,
  roomId = ROOM
): Promise<(string | undefined)[]> =>
  (await repository.fetchRoomMeetings(roomId)).meetings.map(
    entry => entry.meeting?.title
  )

// D901 (Clément, 2026-12-03): a meeting picked in the calendar that the room
// already has is not associated twice: nothing is sent, and it is no failure
describe('associating a meeting picked in the calendar', () => {
  it('sends and associates nothing when a meeting of that Calendar uid is already in the room', async () => {
    const { repository, meetings, save } = setup()
    repository.roomMeetings.set(ROOM, [{ id: 'm1', meeting: meeting('uid-1') }])

    const result = await meetings.associateNewMeeting(
      ROOM,
      'text',
      meeting('uid-1', 'Same event, picked again'),
      'pointer',
      'picked'
    )

    expect(result).toEqual({ ok: false, error: 'already_associated' })
    expect(save).not.toHaveBeenCalled()
    expect(await repository.fetchRoomMessages(ROOM)).toEqual([])
    expect(await titlesOf(repository)).toEqual(['Meeting uid-1'])
  })

  it('tells analytics neither a success nor a failure: it is an information', async () => {
    const { repository, analytics, meetings } = setup()
    repository.roomMeetings.set(ROOM, [{ id: 'm1', meeting: meeting('uid-1') }])

    await meetings.associateNewMeeting(
      ROOM,
      'text',
      meeting('uid-1'),
      'pointer',
      'picked'
    )

    expect(names(analytics)).not.toContain('meeting_associated')
    expect(names(analytics)).not.toContain('meeting_associate_failed')
  })

  it('associates an event whose uid the room does not have, as before', async () => {
    const { repository, analytics, meetings } = setup()
    repository.roomMeetings.set(ROOM, [{ id: 'm1', meeting: meeting('uid-1') }])

    const result = await meetings.associateNewMeeting(
      ROOM,
      'text',
      meeting('uid-2'),
      'pointer',
      'picked'
    )

    expect(result).toEqual({ ok: true })
    expect(await titlesOf(repository)).toEqual([
      'Meeting uid-1',
      'Meeting uid-2'
    ])
    expect(analytics.events).toContainEqual(
      expect.objectContaining({
        name: 'meeting_associated',
        roomId: ROOM,
        source: 'picked'
      })
    )
  })

  it('never takes an event without uid for a duplicate', async () => {
    const { repository, meetings } = setup()
    repository.roomMeetings.set(ROOM, [
      { id: 'm1', meeting: meeting('', 'No uid yet') }
    ])

    const result = await meetings.associateNewMeeting(
      ROOM,
      'text',
      meeting('', 'Another without uid'),
      'pointer',
      'picked'
    )

    expect(result).toEqual({ ok: true })
    expect(await titlesOf(repository)).toEqual([
      'No uid yet',
      'Another without uid'
    ])
  })

  it('can pick again a meeting that was removed from the room', async () => {
    const { repository, meetings } = setup()
    await meetings.associateNewMeeting(
      ROOM,
      'text',
      meeting('uid-1'),
      'pointer',
      'picked'
    )
    const [entry] = (await repository.fetchRoomMeetings(ROOM)).meetings
    await meetings.removeMeeting(ROOM, entry?.id ?? '', 'pointer')

    const result = await meetings.associateNewMeeting(
      ROOM,
      'text',
      meeting('uid-1'),
      'pointer',
      'picked'
    )

    expect(result).toEqual({ ok: true })
    expect(await titlesOf(repository)).toEqual(['Meeting uid-1'])
  })

  it('is not blocked by a meeting of the room whose card cannot be read', async () => {
    const { repository, meetings } = setup()
    repository.roomMeetings.set(ROOM, [{ id: 'm1', meeting: null }])

    const result = await meetings.associateNewMeeting(
      ROOM,
      'text',
      meeting('uid-1'),
      'pointer',
      'picked'
    )

    expect(result).toEqual({ ok: true })
    expect(await titlesOf(repository)).toEqual([undefined, 'Meeting uid-1'])
  })

  it('is not blocked by the same uid in another room', async () => {
    const { repository, meetings } = setup()
    repository.roomMeetings.set(OTHER_ROOM, [
      { id: 'm1', meeting: meeting('uid-1') }
    ])

    const result = await meetings.associateNewMeeting(
      ROOM,
      'text',
      meeting('uid-1'),
      'pointer',
      'picked'
    )

    expect(result).toEqual({ ok: true })
    expect(await titlesOf(repository)).toEqual(['Meeting uid-1'])
  })

  it('associates nothing and says the failure when the meetings of the room cannot be read', async () => {
    const { repository, analytics, meetings, save } = setup()
    jest
      .spyOn(repository, 'fetchRoomMeetings')
      .mockRejectedValue(new Error('offline'))

    const result = await meetings.associateNewMeeting(
      ROOM,
      'text',
      meeting('uid-1'),
      'pointer',
      'picked'
    )

    expect(result.ok).toBe(false)
    expect(result).not.toEqual({ ok: false, error: 'already_associated' })
    expect(save).not.toHaveBeenCalled()
    expect(await repository.fetchRoomMessages(ROOM)).toEqual([])
    expect(names(analytics)).not.toContain('meeting_associated')
  })
})

describe('associating a meeting created in Calendar', () => {
  it('is unchanged: it reads no meeting of the room, and associates, whatever the uid', async () => {
    const { repository, meetings, save } = setup()
    repository.roomMeetings.set(ROOM, [{ id: 'm1', meeting: meeting('uid-1') }])
    const read = jest.spyOn(repository, 'fetchRoomMeetings')

    const result = await meetings.associateNewMeeting(
      ROOM,
      'text',
      meeting('uid-1', 'Created'),
      'pointer',
      'new'
    )

    expect(result).toEqual({ ok: true })
    expect(read).not.toHaveBeenCalled()
    expect(save).toHaveBeenCalledTimes(1)
    expect(await titlesOf(repository)).toEqual(['Meeting uid-1', 'Created'])
  })

  it('is the default source: it reads no meeting of the room either', async () => {
    const { repository, meetings } = setup()
    const read = jest.spyOn(repository, 'fetchRoomMeetings')

    const result = await meetings.associateNewMeeting(
      ROOM,
      'text',
      meeting('uid-1'),
      'pointer'
    )

    expect(result).toEqual({ ok: true })
    expect(read).not.toHaveBeenCalled()
  })
})

// ng gives Admins 80 and a direct message 10, with 100 asked for meetings:
// opening a room opens that state to who works in it.
describe('opening a room to associate meetings', () => {
  it('asks the repository to open the meetings state of the room', async () => {
    const { meetings, repository } = setup()
    const save = jest.spyOn(repository, 'saveMeetingLevel')

    await meetings.openMeetingsToAdmins(ROOM)

    expect(save).toHaveBeenCalledWith(ROOM)
  })

  it('never fails the opening of the room when it cannot', async () => {
    const { meetings, repository } = setup()
    jest
      .spyOn(repository, 'saveMeetingLevel')
      .mockRejectedValue(new Error('network'))

    await expect(meetings.openMeetingsToAdmins(ROOM)).resolves.toBeUndefined()
  })
})
