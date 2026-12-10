import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp } from '@/app/createChatApp'
import { aRoom } from '@/test/builders'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'

// A room muted for a while (Clément, 2026-12-10, after Discord): a level other
// than « All messages » may end by itself. A timed choice stores its end
// (`muteUntil`, epoch ms) with the advanced settings of the room; no end =
// until turned back on. Choosing « All messages » drops the end. When the end
// has passed, any open client (and the start of the app) sets the room back to
// « All messages » and drops the end: `app.rooms.applyExpiredMutes(now)` does it
// and answers the rooms it set back.

const ROOM = '!room:twake.app'
const OTHER = '!other:twake.app'
const THIRD = '!third:twake.app'
const NOW = 1_800_000_000_000
const HOUR = 3_600_000

const ALL_OFF = {
  followAllThreads: false,
  badgeEveryMessage: false,
  desktop: true,
  mobile: true,
  suppressRoomMention: false
}

function setup(): {
  repository: InMemoryChatRepository
  analytics: InMemoryAnalytics
  app: ReturnType<typeof createChatApp>
} {
  const repository = new InMemoryChatRepository({
    rooms: [
      aRoom({ id: ROOM, name: 'Release' }),
      aRoom({ id: OTHER, name: 'Random' }),
      aRoom({ id: THIRD, name: 'Design' })
    ],
    infos: [ROOM, OTHER, THIRD].map(roomId => ({
      roomId,
      name: roomId,
      avatarUrl: null,
      memberCount: 3,
      description: null,
      shareAlias: null,
      notificationLevel: 'all' as const
    }))
  })
  repository.syncState = 'ready'
  const analytics = new InMemoryAnalytics()
  const app = createChatApp({
    ...chatPorts(repository),
    roomManagement: new InMemoryRoomManagement(),
    encryption: new InMemoryEncryption({ validKey: 'k' }),
    verification: new InMemoryEncryption({ validKey: 'k' }),
    analytics
  })
  return { repository, analytics, app }
}

describe('the end of a timed mute', () => {
  it('is kept with the advanced settings of the room', async () => {
    const { app } = setup()

    const result = await app.rooms.setRoomNotificationPrefs(
      ROOM,
      { ...ALL_OFF, muteUntil: NOW + HOUR },
      'pointer'
    )

    expect(result).toEqual({ ok: true })
    expect(await app.rooms.fetchRoomNotificationPrefs(ROOM)).toMatchObject({
      muteUntil: NOW + HOUR
    })
  })

  it('is absent for a room never muted for a while', async () => {
    const { app } = setup()

    expect(
      (await app.rooms.fetchRoomNotificationPrefs(ROOM)).muteUntil
    ).toBeUndefined()
  })

  it('goes away when the user chooses « All messages »', async () => {
    const { app } = setup()
    await app.rooms.setNotificationLevel(ROOM, 'mentions', 'pointer')
    await app.rooms.setRoomNotificationPrefs(
      ROOM,
      { ...ALL_OFF, muteUntil: NOW + HOUR },
      'pointer'
    )

    expect((await app.rooms.fetchRoomNotificationPrefs(ROOM)).muteUntil).toBe(
      NOW + HOUR
    )

    const result = await app.rooms.setNotificationLevel(ROOM, 'all', 'pointer')

    expect(result).toEqual({ ok: true })
    expect(
      (await app.rooms.fetchRoomNotificationPrefs(ROOM)).muteUntil
    ).toBeUndefined()
  })

  it('stays when the user changes from « Only @mentions » to « Nothing »', async () => {
    const { app } = setup()
    await app.rooms.setNotificationLevel(ROOM, 'mentions', 'pointer')
    await app.rooms.setRoomNotificationPrefs(
      ROOM,
      { ...ALL_OFF, muteUntil: NOW + HOUR },
      'pointer'
    )

    await app.rooms.setNotificationLevel(ROOM, 'none', 'pointer')

    expect(await app.rooms.fetchRoomNotificationPrefs(ROOM)).toMatchObject({
      muteUntil: NOW + HOUR
    })
  })

  it('leaves the other rooms their end when one room goes back to « All messages »', async () => {
    const { app } = setup()
    await app.rooms.setNotificationLevel(OTHER, 'mentions', 'pointer')
    await app.rooms.setRoomNotificationPrefs(
      OTHER,
      { ...ALL_OFF, muteUntil: NOW + HOUR },
      'pointer'
    )

    await app.rooms.setNotificationLevel(ROOM, 'all', 'pointer')

    expect(await app.rooms.fetchRoomNotificationPrefs(OTHER)).toMatchObject({
      muteUntil: NOW + HOUR
    })
  })
})

describe('the mutes whose end has passed', () => {
  async function muted(
    app: ReturnType<typeof createChatApp>,
    roomId: string,
    level: 'mentions' | 'none',
    muteUntil?: number
  ): Promise<void> {
    await app.rooms.setNotificationLevel(roomId, level, 'pointer')
    await app.rooms.setRoomNotificationPrefs(
      roomId,
      { ...ALL_OFF, muteUntil },
      'pointer'
    )
  }

  it('sets a « Only @mentions » room back to « All messages » and drops its end', async () => {
    const { app, repository } = setup()
    await muted(app, ROOM, 'mentions', NOW - 1000)

    const back = await app.rooms.applyExpiredMutes(NOW)

    expect(back).toEqual([ROOM])
    expect((await repository.fetchRoomFlags(ROOM)).notificationLevel).toBe(
      'all'
    )
    expect(
      (await app.rooms.fetchRoomNotificationPrefs(ROOM)).muteUntil
    ).toBeUndefined()
  })

  it('does the same for a « Nothing » room', async () => {
    const { app, repository } = setup()
    await muted(app, ROOM, 'none', NOW - 1000)

    await app.rooms.applyExpiredMutes(NOW)

    expect((await repository.fetchRoomFlags(ROOM)).notificationLevel).toBe(
      'all'
    )
  })

  it('leaves a mute that ends later as it is', async () => {
    const { app, repository } = setup()
    await muted(app, ROOM, 'mentions', NOW + HOUR)

    const back = await app.rooms.applyExpiredMutes(NOW)

    expect(back).toEqual([])
    expect((await repository.fetchRoomFlags(ROOM)).notificationLevel).toBe(
      'mentions'
    )
    expect(await app.rooms.fetchRoomNotificationPrefs(ROOM)).toMatchObject({
      muteUntil: NOW + HOUR
    })
  })

  it('leaves a room muted until turned back on (no end) as it is', async () => {
    const { app, repository } = setup()
    await muted(app, ROOM, 'none')

    const back = await app.rooms.applyExpiredMutes(NOW)

    expect(back).toEqual([])
    expect((await repository.fetchRoomFlags(ROOM)).notificationLevel).toBe(
      'none'
    )
  })

  it('sets back every room that is over and only those', async () => {
    const { app, repository } = setup()
    await muted(app, ROOM, 'mentions', NOW - HOUR)
    await muted(app, OTHER, 'none', NOW - 1)
    await muted(app, THIRD, 'mentions', NOW + HOUR)

    const back = await app.rooms.applyExpiredMutes(NOW)

    expect(back.toSorted()).toEqual([ROOM, OTHER])
    expect((await repository.fetchRoomFlags(THIRD)).notificationLevel).toBe(
      'mentions'
    )
  })

  it('keeps the other advanced settings of the room when it drops the end', async () => {
    const { app } = setup()
    await app.rooms.setNotificationLevel(ROOM, 'mentions', 'pointer')
    await app.rooms.setRoomNotificationPrefs(
      ROOM,
      {
        ...ALL_OFF,
        followAllThreads: true,
        desktop: false,
        muteUntil: NOW - 1000
      },
      'pointer'
    )

    await app.rooms.applyExpiredMutes(NOW)

    expect(await app.rooms.fetchRoomNotificationPrefs(ROOM)).toMatchObject({
      followAllThreads: true,
      desktop: false
    })
  })

  it('does nothing twice: the second call finds nothing over', async () => {
    const { app } = setup()
    await muted(app, ROOM, 'mentions', NOW - 1000)
    await app.rooms.applyExpiredMutes(NOW)

    expect(await app.rooms.applyExpiredMutes(NOW)).toEqual([])
  })

  it('answers nothing when no room is muted', async () => {
    const { app } = setup()

    expect(await app.rooms.applyExpiredMutes(NOW)).toEqual([])
  })
})
