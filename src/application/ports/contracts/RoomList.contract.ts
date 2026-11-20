// One suite of behaviours for `RoomList`, run against the in-memory fake
// (`npm test`) and against the Matrix adapter on Synapse (`npm run
// test:integration`). A bug from a gap between the two adds a case here.
//
// The unread threads of every room (D690) are read in ONE call of the port,
// not two per room: with the shared worker each call is a round trip, and
// 500 rooms made 1001 of them.
import { type RoomList } from '@/application/ports/RoomList'

export interface RoomListSubject {
  port: RoomList
  /** A room the user is in, with something to read in it. */
  roomId: string
}

export function describeRoomListContract(
  make: () => Promise<RoomListSubject>
): void {
  let subject: RoomListSubject
  let port: RoomList

  beforeEach(async () => {
    subject = await make()
    port = subject.port
  })

  it('reads the state and the flags of every room of the list in one call', async () => {
    const listed = (await port.fetchRoomList()).map(({ room }) => room.id)
    const states = await port.fetchRoomReadStates()

    expect(listed).toContain(subject.roomId)
    expect(states.map(entry => entry.roomId).toSorted()).toEqual(
      listed.toSorted()
    )
  })

  it('gives each room what the calls of one room give', async () => {
    await port.saveMarkedUnread(subject.roomId, true)

    const states = await port.fetchRoomReadStates()

    expect(
      states.find(entry => entry.roomId === subject.roomId)?.flags
    ).toEqual(await port.fetchRoomFlags(subject.roomId))
    for (const entry of states) {
      expect(entry.state).toEqual(await port.fetchRoomReadState(entry.roomId))
      expect(entry.flags).toEqual(await port.fetchRoomFlags(entry.roomId))
    }
  })

  it('shows a flag just set, as the call of one room does', async () => {
    await port.saveMarkedUnread(subject.roomId, true)

    const entry = (await port.fetchRoomReadStates()).find(
      each => each.roomId === subject.roomId
    )

    expect(entry?.flags.isMarkedUnread).toBe(true)
  })

  // « Advanced settings » of a room (Clément, 2026-11-20): « Follow every
  // thread » and « Badge every new message », in the flags of the room
  it('shows the advanced settings just saved in the flags of the room and of the list', async () => {
    const saved = await port.saveRoomNotificationPrefs(subject.roomId, {
      followAllThreads: true,
      badgeEveryMessage: true
    })

    expect(saved).toEqual({ ok: true })
    expect(await port.fetchRoomFlags(subject.roomId)).toMatchObject({
      followAllThreads: true,
      badgeEveryMessage: true
    })
    const entry = (await port.fetchRoomReadStates()).find(
      each => each.roomId === subject.roomId
    )
    expect(entry?.flags).toMatchObject({
      followAllThreads: true,
      badgeEveryMessage: true
    })
  })

  it('switches one setting off and keeps the other', async () => {
    await port.saveRoomNotificationPrefs(subject.roomId, {
      followAllThreads: true,
      badgeEveryMessage: true
    })

    await port.saveRoomNotificationPrefs(subject.roomId, {
      followAllThreads: false,
      badgeEveryMessage: true
    })
    const flags = await port.fetchRoomFlags(subject.roomId)

    expect(flags.followAllThreads ?? false).toBe(false)
    expect(flags.badgeEveryMessage).toBe(true)
  })

  it('leaves the level of the room as it was', async () => {
    const before = (await port.fetchRoomFlags(subject.roomId)).notificationLevel

    await port.saveRoomNotificationPrefs(subject.roomId, {
      followAllThreads: true,
      badgeEveryMessage: true
    })

    expect((await port.fetchRoomFlags(subject.roomId)).notificationLevel).toBe(
      before
    )
  })

  it('reads a room with both settings off as neither', async () => {
    await port.saveRoomNotificationPrefs(subject.roomId, {
      followAllThreads: true,
      badgeEveryMessage: true
    })

    await port.saveRoomNotificationPrefs(subject.roomId, {
      followAllThreads: false,
      badgeEveryMessage: false
    })
    const flags = await port.fetchRoomFlags(subject.roomId)

    expect(flags.followAllThreads ?? false).toBe(false)
    expect(flags.badgeEveryMessage ?? false).toBe(false)
  })
}
