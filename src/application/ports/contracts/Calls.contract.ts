import { type Calls } from '@/application/ports/Calls'

export interface CallsSubject {
  port: Calls
  userId: string
  roomId: string
  encryptedRoomId: string
  unknownRoomId: string
  focusUrl: string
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

  it.todo(
    'lists the user among the members of the call once they join, the room active, and takes them out when they leave'
  )
  it.todo('tells the listeners when the members of a call change')
}
