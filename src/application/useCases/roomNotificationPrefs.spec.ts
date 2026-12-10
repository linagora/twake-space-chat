import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { InMemoryNotifier } from '@/adapters/memory/InMemoryNotifier'
import { createChatApp } from '@/app/createChatApp'
import { type IncomingNotice } from '@/domain/notifications'
import { NO_FLAGS } from '@/domain/readState'
import { aRoom } from '@/test/builders'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'

import { makeWatchNotifications } from './notifications'

// « Advanced settings » of a room (Clément, 2026-11-20): « Follow every
// thread » and « Badge every new message », saved for this room, tracked as
// `room_notification_prefs_changed`, `room_notification_prefs_failed` on error.
// The badge switch counts the messages of a « mentions only » or « nothing »
// room; its notifications do not change.

const ROOM = '!room:twake.app'

const setup = (): {
  repository: InMemoryChatRepository
  analytics: InMemoryAnalytics
  app: ReturnType<typeof createChatApp>
} => {
  const repository = new InMemoryChatRepository({
    rooms: [aRoom({ id: ROOM, name: 'Release' })],
    readStates: [
      {
        roomId: ROOM,
        main: { unreadCount: 3, mentionCount: 0, latestEventId: '$e' },
        threads: []
      }
    ]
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

describe('the advanced settings of a room', () => {
  it('are both off for a room never set', async () => {
    const { app } = setup()

    expect(await app.rooms.fetchRoomNotificationPrefs(ROOM)).toEqual({
      followAllThreads: false,
      suppressRoomMention: false,
      badgeEveryMessage: false,
      desktop: true,
      mobile: true
    })
  })

  it('read back what was saved for the room', async () => {
    const { app } = setup()

    const result = await app.rooms.setRoomNotificationPrefs(
      ROOM,
      {
        followAllThreads: true,
        suppressRoomMention: false,
        badgeEveryMessage: false,
        desktop: true,
        mobile: true
      },
      'pointer'
    )

    expect(result).toEqual({ ok: true })
    expect(await app.rooms.fetchRoomNotificationPrefs(ROOM)).toEqual({
      followAllThreads: true,
      suppressRoomMention: false,
      badgeEveryMessage: false,
      desktop: true,
      mobile: true
    })
  })

  it('track the change with both switches', async () => {
    const { app, analytics } = setup()

    await app.rooms.setRoomNotificationPrefs(
      ROOM,
      {
        followAllThreads: false,
        suppressRoomMention: false,
        badgeEveryMessage: true,
        desktop: true,
        mobile: true
      },
      'pointer'
    )

    expect(analytics.events).toContainEqual(
      expect.objectContaining({
        name: 'room_notification_prefs_changed',
        roomId: ROOM,
        followAllThreads: false,
        suppressRoomMention: false,
        badgeEveryMessage: true
      })
    )
  })

  it('track a save that failed, and say so', async () => {
    const { app, analytics, repository } = setup()
    repository.failsRoomNotificationPrefs = true

    const result = await app.rooms.setRoomNotificationPrefs(
      ROOM,
      {
        followAllThreads: true,
        suppressRoomMention: false,
        badgeEveryMessage: true,
        desktop: true,
        mobile: true
      },
      'pointer'
    )

    expect(result.ok).toBe(false)
    expect(analytics.events).toContainEqual(
      expect.objectContaining({
        name: 'room_notification_prefs_failed',
        roomId: ROOM
      })
    )
    expect(await app.rooms.fetchRoomNotificationPrefs(ROOM)).toEqual({
      followAllThreads: false,
      suppressRoomMention: false,
      badgeEveryMessage: false,
      desktop: true,
      mobile: true
    })
  })

  it('never change the notification level of the room', async () => {
    const { app, repository } = setup()
    repository.flags.set(ROOM, { ...NO_FLAGS, notificationLevel: 'mentions' })

    await app.rooms.setRoomNotificationPrefs(
      ROOM,
      {
        followAllThreads: true,
        suppressRoomMention: false,
        badgeEveryMessage: true,
        desktop: true,
        mobile: true
      },
      'pointer'
    )

    expect((await repository.fetchRoomFlags(ROOM)).notificationLevel).toBe(
      'mentions'
    )
  })
})

describe('a « mentions only » room that badges every new message, in the room list', () => {
  it('shows its unread messages as a count, not in grey', async () => {
    const { app, repository } = setup()
    repository.flags.set(ROOM, { ...NO_FLAGS, notificationLevel: 'mentions' })

    await app.rooms.setRoomNotificationPrefs(
      ROOM,
      {
        followAllThreads: false,
        suppressRoomMention: false,
        badgeEveryMessage: true,
        desktop: true,
        mobile: true
      },
      'pointer'
    )
    const [entry] = await app.rooms.fetchRoomList()

    expect(entry?.unread.unreadCount).toBe(3)
    expect(entry?.silentCount ?? 0).toBe(0)
  })

  it('shows them in grey again once the switch is off', async () => {
    const { app, repository } = setup()
    repository.flags.set(ROOM, { ...NO_FLAGS, notificationLevel: 'mentions' })
    await app.rooms.setRoomNotificationPrefs(
      ROOM,
      {
        followAllThreads: false,
        suppressRoomMention: false,
        badgeEveryMessage: true,
        desktop: true,
        mobile: true
      },
      'pointer'
    )

    await app.rooms.setRoomNotificationPrefs(
      ROOM,
      {
        followAllThreads: false,
        suppressRoomMention: false,
        badgeEveryMessage: false,
        desktop: true,
        mobile: true
      },
      'pointer'
    )
    const [entry] = await app.rooms.fetchRoomList()

    expect(entry?.unread.unreadCount).toBe(0)
    expect(entry?.silentCount).toBe(3)
  })
})

describe('the notifications of a room that badges every new message', () => {
  const NOTICE: IncomingNotice = {
    roomId: ROOM,
    roomName: 'Release',
    messageId: '$1',
    senderName: 'Bob',
    text: 'shipping Friday',
    isOwn: false,
    isDirect: false,
    isMention: false
  }
  const flush = (): Promise<void> => new Promise(resolve => setTimeout(resolve))

  const watch = (
    repository: InMemoryChatRepository
  ): { notifier: InMemoryNotifier } => {
    const notifier = new InMemoryNotifier()
    makeWatchNotifications({ ...chatPorts(repository), notifier })({
      isRoomOnScreen: () => false,
      onOpen: () => undefined
    })
    return { notifier }
  }

  it('stay at mentions only in a « mentions only » room', async () => {
    const { app, repository } = setup()
    repository.flags.set(ROOM, { ...NO_FLAGS, notificationLevel: 'mentions' })
    await app.rooms.setRoomNotificationPrefs(
      ROOM,
      {
        followAllThreads: false,
        suppressRoomMention: false,
        badgeEveryMessage: true,
        desktop: true,
        mobile: true
      },
      'pointer'
    )
    const { notifier } = watch(repository)

    repository.emitIncoming(NOTICE)
    repository.emitIncoming({ ...NOTICE, messageId: '$2', isMention: true })
    await flush()

    expect(notifier.shown.map(shown => shown.tag)).toEqual(['$2'])
  })

  it('stay silent in a « nothing » room', async () => {
    const { app, repository } = setup()
    repository.flags.set(ROOM, { ...NO_FLAGS, notificationLevel: 'none' })
    await app.rooms.setRoomNotificationPrefs(
      ROOM,
      {
        followAllThreads: false,
        suppressRoomMention: false,
        badgeEveryMessage: true,
        desktop: true,
        mobile: true
      },
      'pointer'
    )
    const { notifier } = watch(repository)

    repository.emitIncoming(NOTICE)
    repository.emitIncoming({ ...NOTICE, messageId: '$2', isMention: true })
    await flush()

    expect(notifier.shown).toEqual([])
  })
})

// Decision of the coordinator (2026-11-20): opening a « Nothing » room that
// badges every new message reads what its row shows, as for the other rooms
describe('opening a « nothing » room', () => {
  it('starts at its unread messages when it badges every new message', async () => {
    const { app, repository } = setup()
    repository.flags.set(ROOM, { ...NO_FLAGS, notificationLevel: 'none' })
    await app.rooms.setRoomNotificationPrefs(
      ROOM,
      {
        followAllThreads: false,
        suppressRoomMention: false,
        badgeEveryMessage: true,
        desktop: true,
        mobile: true
      },
      'pointer'
    )

    expect(await app.rooms.fetchTimelineUnread(ROOM)).toEqual({
      main: 3,
      threadId: null
    })
  })

  it('counts nothing to read when it does not, as before', async () => {
    const { app, repository } = setup()
    repository.flags.set(ROOM, { ...NO_FLAGS, notificationLevel: 'none' })

    expect(await app.rooms.fetchTimelineUnread(ROOM)).toEqual({
      main: 0,
      threadId: null
    })
  })
})
