import { type RoomList } from '@/application/ports/RoomList'

export interface RoomListSubject {
  port: RoomList
  roomId: string
  mentionId: string
  encryptedRoomId: string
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

  it('says that a room in the clear is not encrypted, and that an encrypted one is', async () => {
    const rooms = (await port.fetchRoomList()).map(({ room }) => room)
    const isEncrypted = (id: string): boolean | undefined =>
      rooms.find(room => room.id === id)?.isEncrypted

    expect(isEncrypted(subject.roomId)).toBe(false)
    expect(isEncrypted(subject.encryptedRoomId)).toBe(true)
  })

  it('lists the unread mention of a room in its read state, with its time', async () => {
    const state = await port.fetchRoomReadState(subject.roomId)

    expect(state?.main.mentionCount).toBe(1)
    expect(state?.main.mentions).toEqual([
      { eventId: subject.mentionId, at: expect.any(Number) as number }
    ])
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

  it('shows the advanced settings just saved in the flags of the room and of the list', async () => {
    const saved = await port.saveRoomNotificationPrefs(subject.roomId, {
      followAllThreads: true,
      suppressRoomMention: false,
      badgeEveryMessage: true,
      desktop: true,
      mobile: true
    })

    expect(saved).toEqual({ ok: true })
    expect(await port.fetchRoomFlags(subject.roomId)).toMatchObject({
      followAllThreads: true,
      suppressRoomMention: false,
      badgeEveryMessage: true
    })
    const entry = (await port.fetchRoomReadStates()).find(
      each => each.roomId === subject.roomId
    )
    expect(entry?.flags).toMatchObject({
      followAllThreads: true,
      suppressRoomMention: false,
      badgeEveryMessage: true
    })
  })

  it('switches one setting off and keeps the other', async () => {
    await port.saveRoomNotificationPrefs(subject.roomId, {
      followAllThreads: true,
      suppressRoomMention: false,
      badgeEveryMessage: true,
      desktop: true,
      mobile: true
    })

    await port.saveRoomNotificationPrefs(subject.roomId, {
      followAllThreads: false,
      suppressRoomMention: false,
      badgeEveryMessage: true,
      desktop: true,
      mobile: true
    })
    const flags = await port.fetchRoomFlags(subject.roomId)

    expect(flags.followAllThreads ?? false).toBe(false)
    expect(flags.badgeEveryMessage).toBe(true)
  })

  it('leaves the level of the room as it was', async () => {
    const before = (await port.fetchRoomFlags(subject.roomId)).notificationLevel

    await port.saveRoomNotificationPrefs(subject.roomId, {
      followAllThreads: true,
      suppressRoomMention: false,
      badgeEveryMessage: true,
      desktop: true,
      mobile: true
    })

    expect((await port.fetchRoomFlags(subject.roomId)).notificationLevel).toBe(
      before
    )
  })

  it('reads a room with both settings off as neither', async () => {
    await port.saveRoomNotificationPrefs(subject.roomId, {
      followAllThreads: true,
      suppressRoomMention: false,
      badgeEveryMessage: true,
      desktop: true,
      mobile: true
    })

    await port.saveRoomNotificationPrefs(subject.roomId, {
      followAllThreads: false,
      suppressRoomMention: false,
      badgeEveryMessage: false,
      desktop: true,
      mobile: true
    })
    const flags = await port.fetchRoomFlags(subject.roomId)

    expect(flags.followAllThreads ?? false).toBe(false)
    expect(flags.badgeEveryMessage ?? false).toBe(false)
  })
  const DEVICES_ON = {
    followAllThreads: false,
    suppressRoomMention: false,
    badgeEveryMessage: false,
    desktop: true,
    mobile: true
  }

  it('reads Desktop and Mobile on for a room never set', async () => {
    const flags = await port.fetchRoomFlags(subject.roomId)

    expect(flags.desktop ?? true).toBe(true)
    expect(flags.mobile ?? true).toBe(true)
  })

  it('shows Desktop and Mobile off just saved in the flags of the room and of the list', async () => {
    const saved = await port.saveRoomNotificationPrefs(subject.roomId, {
      ...DEVICES_ON,
      desktop: false,
      mobile: false
    })

    expect(saved).toEqual({ ok: true })
    expect(await port.fetchRoomFlags(subject.roomId)).toMatchObject({
      desktop: false,
      mobile: false
    })
    const entry = (await port.fetchRoomReadStates()).find(
      each => each.roomId === subject.roomId
    )
    expect(entry?.flags).toMatchObject({ desktop: false, mobile: false })
  })

  it('turns Mobile off and leaves the level of the room as it was', async () => {
    const before = (await port.fetchRoomFlags(subject.roomId)).notificationLevel

    await port.saveRoomNotificationPrefs(subject.roomId, {
      ...DEVICES_ON,
      mobile: false
    })
    const flags = await port.fetchRoomFlags(subject.roomId)

    expect(flags).toMatchObject({ mobile: false })
    expect(flags.notificationLevel).toBe(before)
    expect(flags.desktop ?? true).toBe(true)
  })

  it('turns Desktop and Mobile back on', async () => {
    await port.saveRoomNotificationPrefs(subject.roomId, {
      ...DEVICES_ON,
      desktop: false,
      mobile: false
    })

    await port.saveRoomNotificationPrefs(subject.roomId, DEVICES_ON)
    const flags = await port.fetchRoomFlags(subject.roomId)

    expect(flags.desktop ?? true).toBe(true)
    expect(flags.mobile ?? true).toBe(true)
  })

  it('keeps Desktop and Mobile off when another setting of the room changes', async () => {
    await port.saveRoomNotificationPrefs(subject.roomId, {
      ...DEVICES_ON,
      desktop: false,
      mobile: false
    })

    await port.saveRoomNotificationPrefs(subject.roomId, {
      ...DEVICES_ON,
      followAllThreads: true,
      desktop: false,
      mobile: false
    })

    expect(await port.fetchRoomFlags(subject.roomId)).toMatchObject({
      followAllThreads: true,
      desktop: false,
      mobile: false
    })
  })

  const ROOM_EXTRAS_OFF = { ...DEVICES_ON, suppressRoomMention: false }
  const END_OF_MUTE = 1_800_000_000_000

  it('reads « Suppress @room » off for a room that never had it', async () => {
    const flags = await port.fetchRoomFlags(subject.roomId)

    expect(flags.suppressRoomMention ?? false).toBe(false)
  })

  it('reads « Suppress @room » on once saved, and off once saved off again', async () => {
    await port.saveRoomNotificationPrefs(subject.roomId, {
      ...ROOM_EXTRAS_OFF,
      suppressRoomMention: true
    })
    expect(await port.fetchRoomFlags(subject.roomId)).toMatchObject({
      suppressRoomMention: true
    })

    await port.saveRoomNotificationPrefs(subject.roomId, ROOM_EXTRAS_OFF)

    expect(
      (await port.fetchRoomFlags(subject.roomId)).suppressRoomMention ?? false
    ).toBe(false)
  })

  it('reads the end of a timed mute once saved, and none once saved without it', async () => {
    await port.saveRoomNotificationPrefs(subject.roomId, {
      ...ROOM_EXTRAS_OFF,
      muteUntil: END_OF_MUTE
    })
    expect(await port.fetchRoomFlags(subject.roomId)).toMatchObject({
      muteUntil: END_OF_MUTE
    })

    await port.saveRoomNotificationPrefs(subject.roomId, ROOM_EXTRAS_OFF)

    expect(
      (await port.fetchRoomFlags(subject.roomId)).muteUntil
    ).toBeUndefined()
  })

  it('keeps « Suppress @room » and the end of the mute when another setting changes', async () => {
    await port.saveRoomNotificationPrefs(subject.roomId, {
      ...ROOM_EXTRAS_OFF,
      suppressRoomMention: true,
      muteUntil: END_OF_MUTE
    })

    await port.saveRoomNotificationPrefs(subject.roomId, {
      ...ROOM_EXTRAS_OFF,
      suppressRoomMention: true,
      muteUntil: END_OF_MUTE,
      followAllThreads: true
    })

    expect(await port.fetchRoomFlags(subject.roomId)).toMatchObject({
      followAllThreads: true,
      suppressRoomMention: true,
      muteUntil: END_OF_MUTE
    })
  })
}
