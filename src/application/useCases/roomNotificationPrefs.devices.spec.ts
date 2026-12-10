import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { InMemoryNotifier } from '@/adapters/memory/InMemoryNotifier'
import { createChatApp } from '@/app/createChatApp'
import {
  type IncomingNotice,
  type NotificationLevel
} from '@/domain/notifications'
import { NO_FLAGS } from '@/domain/readState'
import { aRoom } from '@/test/builders'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'

import { makeWatchNotifications } from './notifications'

// « Desktop notifications » and « Mobile notifications » of a room (Clément,
// 2026-11-20, after Slack's « Advanced settings »), both on by default:
// - Desktop off: the web app (every tab, every browser of the account) shows
//   no notification and plays no sound for this room, whatever its level,
//   mentions included. Unread counts are unchanged.
// - Mobile off: the server pushes nothing for this room (a push rule); the
//   tab keeps notifying by its level while Desktop is on.
// - Both off: nothing anywhere.
// Analytics: `room_notification_prefs_changed` carries `desktop` and `mobile`.

const ROOM = '!room:twake.app'
const OTHER = '!other:twake.app'

const ALL_ON = {
  followAllThreads: false,
  suppressRoomMention: false,
  badgeEveryMessage: false,
  desktop: true,
  mobile: true
}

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

function setup(level: NotificationLevel = 'all'): {
  repository: InMemoryChatRepository
  analytics: InMemoryAnalytics
  app: ReturnType<typeof createChatApp>
} {
  const repository = new InMemoryChatRepository({
    rooms: [
      aRoom({ id: ROOM, name: 'Release' }),
      aRoom({ id: OTHER, name: 'Random' })
    ],
    readStates: [
      {
        roomId: ROOM,
        main: { unreadCount: 3, mentionCount: 1, latestEventId: '$e' },
        threads: []
      }
    ]
  })
  repository.syncState = 'ready'
  repository.flags.set(ROOM, { ...NO_FLAGS, notificationLevel: level })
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

const flush = (): Promise<void> => new Promise(resolve => setTimeout(resolve))

/** The notifications of the tab, the page visible and the room not on screen. */
function watch(
  repository: InMemoryChatRepository,
  isShownByWorker = false
): InMemoryNotifier {
  const notifier = new InMemoryNotifier()
  notifier.preferences = { browser: true, sound: true, showText: true }
  makeWatchNotifications({ ...chatPorts(repository), notifier })({
    isRoomOnScreen: () => false,
    isShownByWorker: () => isShownByWorker,
    onOpen: () => undefined
  })
  return notifier
}

/** A plain message, a mention, and a direct message, of the room. */
async function threeMessages(
  repository: InMemoryChatRepository,
  roomId = ROOM
): Promise<void> {
  repository.emitIncoming({ ...NOTICE, roomId, messageId: `${roomId}$1` })
  repository.emitIncoming({
    ...NOTICE,
    roomId,
    messageId: `${roomId}$2`,
    isMention: true
  })
  repository.emitIncoming({
    ...NOTICE,
    roomId,
    messageId: `${roomId}$3`,
    isDirect: true
  })
  await flush()
}

describe('« Desktop notifications » and « Mobile notifications » of a room', () => {
  it('read back Desktop off and Mobile off once saved', async () => {
    const { app } = setup()

    const result = await app.rooms.setRoomNotificationPrefs(
      ROOM,
      { ...ALL_ON, desktop: false, mobile: false },
      'pointer'
    )

    expect(result).toEqual({ ok: true })
    expect(await app.rooms.fetchRoomNotificationPrefs(ROOM)).toEqual({
      ...ALL_ON,
      desktop: false,
      mobile: false
    })
  })

  it('read back on once turned on again', async () => {
    const { app } = setup()
    await app.rooms.setRoomNotificationPrefs(
      ROOM,
      { ...ALL_ON, desktop: false, mobile: false },
      'pointer'
    )

    await app.rooms.setRoomNotificationPrefs(ROOM, ALL_ON, 'pointer')

    expect(await app.rooms.fetchRoomNotificationPrefs(ROOM)).toEqual(ALL_ON)
  })

  it('are saved for this room only', async () => {
    const { app } = setup()

    await app.rooms.setRoomNotificationPrefs(
      ROOM,
      { ...ALL_ON, desktop: false, mobile: false },
      'pointer'
    )

    expect(await app.rooms.fetchRoomNotificationPrefs(OTHER)).toEqual(ALL_ON)
  })

  it('never change the notification level of the room', async () => {
    const { app, repository } = setup('mentions')

    await app.rooms.setRoomNotificationPrefs(
      ROOM,
      { ...ALL_ON, desktop: false, mobile: false },
      'pointer'
    )

    expect((await repository.fetchRoomFlags(ROOM)).notificationLevel).toBe(
      'mentions'
    )
  })

  it('track the change with Desktop and Mobile', async () => {
    const { app, analytics } = setup()

    await app.rooms.setRoomNotificationPrefs(
      ROOM,
      { ...ALL_ON, desktop: false, mobile: true },
      'pointer'
    )

    expect(analytics.events).toContainEqual(
      expect.objectContaining({
        name: 'room_notification_prefs_changed',
        roomId: ROOM,
        followAllThreads: false,
        suppressRoomMention: false,
        badgeEveryMessage: false,
        desktop: false,
        mobile: true
      })
    )
  })

  it('say a refused Mobile save failed, track it, and keep Mobile on', async () => {
    const { app, analytics, repository } = setup()
    repository.failsMobilePush = true

    const result = await app.rooms.setRoomNotificationPrefs(
      ROOM,
      { ...ALL_ON, mobile: false },
      'pointer'
    )

    expect(result.ok).toBe(false)
    expect(analytics.events).toContainEqual(
      expect.objectContaining({
        name: 'room_notification_prefs_failed',
        roomId: ROOM
      })
    )
    expect(await app.rooms.fetchRoomNotificationPrefs(ROOM)).toEqual(ALL_ON)
  })
})

describe('the notifications of the tab for a room with Desktop off', () => {
  it('show nothing and play no sound, mentions and direct messages included', async () => {
    const { app, repository } = setup()
    await app.rooms.setRoomNotificationPrefs(
      ROOM,
      { ...ALL_ON, desktop: false },
      'pointer'
    )
    const notifier = watch(repository)

    await threeMessages(repository)

    expect(notifier.shown).toEqual([])
    expect(notifier.sounds).toBe(0)
  })

  it('play no sound either while the page is hidden and the push worker shows the notice', async () => {
    const { app, repository } = setup()
    await app.rooms.setRoomNotificationPrefs(
      ROOM,
      { ...ALL_ON, desktop: false },
      'pointer'
    )
    const notifier = watch(repository, true)

    await threeMessages(repository)

    expect(notifier.sounds).toBe(0)
  })

  it('stay silent at « Mentions only » too, the mention included', async () => {
    const { app, repository } = setup('mentions')
    await app.rooms.setRoomNotificationPrefs(
      ROOM,
      { ...ALL_ON, desktop: false },
      'pointer'
    )
    const notifier = watch(repository)

    await threeMessages(repository)

    expect(notifier.shown).toEqual([])
    expect(notifier.sounds).toBe(0)
  })

  it('still notify the messages of the other rooms', async () => {
    const { app, repository } = setup()
    await app.rooms.setRoomNotificationPrefs(
      ROOM,
      { ...ALL_ON, desktop: false },
      'pointer'
    )
    const notifier = watch(repository)

    await threeMessages(repository, OTHER)

    expect(notifier.shown.map(shown => shown.tag)).toEqual([
      `${OTHER}$1`,
      `${OTHER}$2`,
      `${OTHER}$3`
    ])
  })

  it('notify again once Desktop is back on', async () => {
    const { app, repository } = setup()
    await app.rooms.setRoomNotificationPrefs(
      ROOM,
      { ...ALL_ON, desktop: false },
      'pointer'
    )
    await app.rooms.setRoomNotificationPrefs(ROOM, ALL_ON, 'pointer')
    const notifier = watch(repository)

    await threeMessages(repository)

    expect(notifier.shown).toHaveLength(3)
    expect(notifier.sounds).toBe(3)
  })
})

describe('the notifications of the tab for a room with Mobile off', () => {
  it('still tell every message at « Every message », with the sound, while Desktop is on', async () => {
    const { app, repository } = setup('all')
    await app.rooms.setRoomNotificationPrefs(
      ROOM,
      { ...ALL_ON, mobile: false },
      'pointer'
    )
    const notifier = watch(repository)

    await threeMessages(repository)

    expect(notifier.shown).toHaveLength(3)
    expect(notifier.sounds).toBe(3)
  })

  it('still tell the mentions alone at « Mentions only »', async () => {
    const { app, repository } = setup('mentions')
    await app.rooms.setRoomNotificationPrefs(
      ROOM,
      { ...ALL_ON, mobile: false },
      'pointer'
    )
    const notifier = watch(repository)

    await threeMessages(repository)

    expect(notifier.shown.map(shown => shown.tag)).toEqual([`${ROOM}$2`])
  })
})

describe('a room with Desktop and Mobile off', () => {
  it('tells nothing in the tab', async () => {
    const { app, repository } = setup()
    await app.rooms.setRoomNotificationPrefs(
      ROOM,
      { ...ALL_ON, desktop: false, mobile: false },
      'pointer'
    )
    const notifier = watch(repository)

    await threeMessages(repository)

    expect(notifier.shown).toEqual([])
    expect(notifier.sounds).toBe(0)
  })
})

describe('the unread counts of a room with Desktop off', () => {
  it('are unchanged in the room list, mentions included', async () => {
    const { app } = setup()
    const before = (await app.rooms.fetchRoomList()).find(
      entry => entry.room.id === ROOM
    )?.unread

    await app.rooms.setRoomNotificationPrefs(
      ROOM,
      { ...ALL_ON, desktop: false, mobile: false },
      'pointer'
    )
    const after = (await app.rooms.fetchRoomList()).find(
      entry => entry.room.id === ROOM
    )?.unread

    expect(after).toEqual(before)
    expect(after?.unreadCount).toBe(3)
    expect(after?.mentionCount).toBe(1)
  })
})
