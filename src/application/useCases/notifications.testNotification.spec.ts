import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { InMemoryNotifier } from '@/adapters/memory/InMemoryNotifier'
import { createChatApp } from '@/app/createChatApp'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'

/*
 * Settings › This device, « Send a test notification »: the user checks that
 * the system really shows a notification, right away, whatever the
 * preferences of the rooms.
 */
const setup = (): InMemoryNotifier => {
  const notifier = new InMemoryNotifier()
  notifier.permission = 'granted'
  const app = createChatApp({
    ...chatPorts(new InMemoryChatRepository({})),
    roomManagement: new InMemoryRoomManagement(),
    encryption: new InMemoryEncryption({ validKey: 'k' }),
    verification: new InMemoryEncryption({ validKey: 'k' }),
    analytics: new InMemoryAnalytics(),
    notifier
  })
  void app.notifications.showTestNotification('Test title', 'Test body')
  return notifier
}

describe('showTestNotification', () => {
  it('shows a system notification with the given title and body at once', () => {
    const notifier = setup()

    expect(notifier.shown).toEqual([
      expect.objectContaining({ title: 'Test title', body: 'Test body' })
    ])
  })

  it('looks like a real message: not silent, so the system plays its usual sound', () => {
    const notifier = setup()

    expect(notifier.shown[0]?.silent).not.toBe(true)
  })

  it('plays no sound of its own', () => {
    const notifier = setup()

    expect(notifier.sounds).toBe(0)
  })
})
