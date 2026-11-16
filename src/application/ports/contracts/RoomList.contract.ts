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
}
