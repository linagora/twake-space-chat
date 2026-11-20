// One suite of behaviours for `Calls`, run against the in-memory fake
// (`npm test`) and against the Matrix adapter on Synapse (`npm run
// test:integration`). A bug from a gap between the two adds a case here.
//
// Only the signalling is covered (who is in which call): the media of a call
// is `CallMedia`, which Node cannot run (the e2e tests cover it).
import { type Calls } from '@/application/ports/Calls'

export interface CallsSubject {
  port: Calls
  /** The user of the port. */
  userId: string
  /** A room the user is in, with no call going on, in the clear. */
  roomId: string
  /** An encrypted room the user is in, with no call going on. */
  encryptedRoomId: string
  /** A room the user is not in. */
  unknownRoomId: string
  /** The token service the user joins through. */
  focusUrl: string
  /** Polls `read` until it gives a value: the sync is instant in the fake. */
  settle: <T>(read: () => Promise<T | null | false | undefined>) => Promise<T>
}

const AUDIO = { isVideo: false, isRinging: false, isEncrypted: false }

export function describeCallsContract(make: () => Promise<CallsSubject>): void {
  let subject: CallsSubject
  let port: Calls

  beforeEach(async () => {
    subject = await make()
    port = subject.port
  })

  const join = (): ReturnType<Calls['saveJoin']> =>
    port.saveJoin(subject.roomId, subject.focusUrl, AUDIO)

  it('has no call going on in a room where nobody joined', async () => {
    expect(await port.fetchCallMembers(subject.roomId)).toEqual([])
    expect(await port.fetchActiveCallRoomIds()).not.toContain(subject.roomId)
    expect(await port.fetchIsJoined(subject.roomId)).toBe(false)
  })

  it('encrypts the call of an encrypted room, never of one in the clear (D430)', async () => {
    expect(
      await subject.settle(() =>
        port.fetchCallEncryption(subject.encryptedRoomId)
      )
    ).toBe(true)
    expect(await port.fetchCallEncryption(subject.roomId)).toBe(false)
  })

  it('puts the user in the call once they join, and out of it once they leave', async () => {
    expect(await join()).toEqual({ ok: true })
    await subject.settle(() => port.fetchIsJoined(subject.roomId))

    await port.saveLeave(subject.roomId)

    expect(await port.fetchIsJoined(subject.roomId)).toBe(false)
  })

  it('leaves twice without failing, still out of the call', async () => {
    await join()
    await port.saveLeave(subject.roomId)

    await expect(port.saveLeave(subject.roomId)).resolves.toBeUndefined()

    expect(await port.fetchIsJoined(subject.roomId)).toBe(false)
  })

  it('leaves a room that holds no call, or no room, without failing', async () => {
    await expect(port.saveLeave(subject.roomId)).resolves.toBeUndefined()
    await expect(port.saveLeave(subject.unknownRoomId)).resolves.toBeUndefined()
  })

  // Real on the adapter (the members are the state of the room, the listeners
  // hear its membership events), absent from the fake: its `members` are set
  // by the tests, and making a join fill them and notify breaks the use cases
  // that count their own notifications (calls.characterization.spec.ts) and
  // that end a call when everyone else left (calls.spec.ts). Issue #740.
  it.todo(
    'lists the user among the members of the call once they join, the room active, and takes them out when they leave'
  )
  it.todo('tells the listeners when the members of a call change')
}
