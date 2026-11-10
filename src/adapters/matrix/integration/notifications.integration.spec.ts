// Runs against the stack of e2e/docker: `e2e/scripts/start.sh` first.
import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { InMemoryNotifier } from '@/adapters/memory/InMemoryNotifier'
import { createChatApp } from '@/app/createChatApp'

import { chatPorts } from './chatPorts'
import { makeSharedRoom, startUser, waitFor, type ChatUser } from './chatUsers'

const RUN = String(Date.now())

describe('notifications on a real Synapse', () => {
  let author: ChatUser
  let laptop: ChatUser
  let phone: ChatUser
  let roomId: string

  const unreadOn = async (user: ChatUser): Promise<number> =>
    (await user.app.rooms.fetchRoomList()).find(
      entry => entry.room.id === roomId
    )?.unread.unreadCount ?? -1

  beforeAll(async () => {
    author = await startUser(`nauthor${RUN}`)
    laptop = await startUser(`nreader${RUN}`)
    phone = await startUser(`nreader${RUN}`, { isNewDevice: true })
    roomId = await makeSharedRoom(author, laptop, false)
    await waitFor(() => Promise.resolve(phone.chat.client.getRoom(roomId)))
  }, 120_000)

  afterAll(() => {
    author.chat.stop()
    laptop.chat.stop()
    phone.chat.stop()
  })

  it('clears the badge on one device when the other reads', async () => {
    await author.app.messages.sendMessage(roomId, 'read me anywhere', {
      input: 'keyboard'
    })
    await waitFor(async () => ((await unreadOn(laptop)) === 1 ? true : null))
    await waitFor(async () => ((await unreadOn(phone)) === 1 ? true : null))

    await phone.app.rooms.markRoomAsRead(roomId, 'pointer')

    await waitFor(async () => ((await unreadOn(laptop)) === 0 ? true : null))
    expect(await unreadOn(laptop)).toBe(0)
  })

  it('tells a mention in a muted room, and nothing else there', async () => {
    const notifier = new InMemoryNotifier()
    const watching = createChatApp({
      ...chatPorts(laptop.chat.repository),
      roomManagement: laptop.chat.roomManagement,
      encryption: laptop.chat.encryption,
      verification: laptop.chat.verification,
      analytics: new InMemoryAnalytics(),
      notifier
    })
    await laptop.app.rooms.setNotificationLevel(roomId, 'mentions', 'pointer')
    await waitFor(async () =>
      (await laptop.chat.repository.roomList.fetchRoomFlags(roomId))
        .notificationLevel === 'mentions'
        ? true
        : null
    )
    const stop = watching.notifications.watchNotifications({
      isRoomOnScreen: () => false,
      onOpen: () => undefined
    })
    const laptopId = laptop.chat.client.getUserId() ?? ''
    const name =
      laptop.chat.client.getRoom(roomId)?.getMember(laptopId)?.name ?? laptopId

    await author.app.messages.sendMessage(roomId, 'just chatting', {
      input: 'keyboard'
    })
    await author.app.messages.sendMessage(roomId, `${name} please look`, {
      input: 'keyboard',
      mentions: [{ userId: laptopId, name }]
    })
    await waitFor(() =>
      Promise.resolve(notifier.shown.length > 0 ? true : null)
    )
    stop()

    expect(notifier.shown).toHaveLength(1)
    expect(notifier.shown[0]?.body).toBe(`${name} please look`)
  })

  // « Do not disturb » is the master push rule (Clément, 2026-11-10): the
  // server pushes nothing while it is on, the app tells nothing, and its
  // own counts stay as they were: the mention still counts
  it('with « Do not disturb » on, a mention tells nothing but still counts, in the room and the Activity', async () => {
    const notifier = new InMemoryNotifier()
    const watching = createChatApp({
      ...chatPorts(laptop.chat.repository),
      roomManagement: laptop.chat.roomManagement,
      encryption: laptop.chat.encryption,
      verification: laptop.chat.verification,
      analytics: new InMemoryAnalytics(),
      notifier
    })
    expect(await laptop.chat.notificationRules.saveDoNotDisturb(true)).toEqual({
      ok: true
    })
    try {
      await waitFor(async () =>
        (await laptop.chat.notificationRules.fetchDoNotDisturb()) ? true : null
      )
      const stop = watching.notifications.watchNotifications({
        isRoomOnScreen: () => false,
        onOpen: () => undefined
      })
      const laptopId = laptop.chat.client.getUserId() ?? ''
      const name =
        laptop.chat.client.getRoom(roomId)?.getMember(laptopId)?.name ??
        laptopId
      const text = `${name} quiet please ${RUN}`
      // The case before left a mention unread here: the new one adds to it
      const mentionsBefore =
        (await laptop.app.rooms.fetchRoomList()).find(
          found => found.room.id === roomId
        )?.unread.mentionCount ?? 0

      await author.app.messages.sendMessage(roomId, text, {
        input: 'keyboard',
        mentions: [{ userId: laptopId, name }]
      })
      const entry = await waitFor(async () =>
        (await laptop.app.rooms.fetchRoomList()).find(
          found =>
            found.room.id === roomId &&
            found.unread.mentionCount > mentionsBefore
        )
      )
      const activity = await waitFor(async () => {
        const { mentions } = await laptop.app.notifications.fetchActivity()
        return mentions.some(mention => mention.message.text === text)
      })
      stop()

      expect(entry.unread.mentionCount).toBe(mentionsBefore + 1)
      expect(activity).toBe(true)
      expect(notifier.shown).toEqual([])
      expect(notifier.sounds).toBe(0)
    } finally {
      await laptop.chat.notificationRules.saveDoNotDisturb(false)
    }
  })
})
