import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { DEFAULT_SETTINGS } from '@/domain/notifications'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { chatPorts } from '@/test/fakes/chatPorts'

import {
  makeSaveNotificationSettings,
  makeSavePrivateReceipts,
  makeFetchAutoplay,
  makeSaveAutoplay,
  makeSetNotificationLevel,
  makeSetRoomTag
} from './roomActions'

describe('setNotificationLevel', () => {
  it('sets the level of the room and tracks the action and its success', async () => {
    const chatRepository = new InMemoryChatRepository({
      infos: [
        {
          roomId: '!a',
          name: 'A',
          avatarUrl: null,
          memberCount: 1,
          description: null,
          shareAlias: null,
          notificationLevel: 'all'
        }
      ]
    })
    const analytics = new InMemoryAnalytics()

    const result = await makeSetNotificationLevel({
      ...chatPorts(chatRepository),
      analytics
    })('!a', 'mentions', 'pointer')

    expect(result).toEqual({ ok: true })
    expect((await chatRepository.fetchRoomInfo('!a'))?.notificationLevel).toBe(
      'mentions'
    )
    expect((await chatRepository.fetchRoomFlags('!a')).notificationLevel).toBe(
      'mentions'
    )
    expect(analytics.events[0]).toEqual({
      name: 'room_notifications_changed',
      roomId: '!a',
      level: 'mentions',
      input: 'pointer'
    })
  })

  it('fails for a room it does not know', async () => {
    const result = await makeSetNotificationLevel({
      ...chatPorts(new InMemoryChatRepository({})),
      analytics: new InMemoryAnalytics()
    })('!x', 'none', 'pointer')

    expect(result).toEqual({ ok: false, error: 'room_not_found' })
  })
})

describe('setRoomTag', () => {
  it('files a room among the favourites, then back by its kind, tracking both', async () => {
    const chatRepository = new InMemoryChatRepository({})
    const analytics = new InMemoryAnalytics()
    const setRoomTag = makeSetRoomTag({
      ...chatPorts(chatRepository),
      analytics
    })

    expect(await setRoomTag('!a', 'favourite', 'pointer')).toEqual({ ok: true })
    expect((await chatRepository.fetchRoomFlags('!a')).tag).toBe('favourite')

    await setRoomTag('!a', null, 'keyboard')
    expect((await chatRepository.fetchRoomFlags('!a')).tag).toBeNull()
    expect(analytics.events).toEqual([
      {
        name: 'room_tag_changed',
        roomId: '!a',
        tag: 'favourite',
        input: 'pointer'
      },
      { name: 'room_tag_changed', roomId: '!a', tag: 'none', input: 'keyboard' }
    ])
  })
})

describe('saveNotificationSettings', () => {
  it('saves the defaults of the account and tracks them', async () => {
    const chatRepository = new InMemoryChatRepository({})
    const analytics = new InMemoryAnalytics()
    const settings = {
      ...DEFAULT_SETTINGS,
      groups: 'mentions',
      notices: true
    } as const

    await makeSaveNotificationSettings({
      ...chatPorts(chatRepository),
      analytics
    })(settings, 'pointer')

    expect(await chatRepository.fetchNotificationSettings()).toEqual(settings)
    expect(analytics.events[0]).toMatchObject({
      name: 'notification_settings_changed',
      groups: 'mentions',
      notices: true
    })
  })
})

describe('savePrivateReceipts', () => {
  it('saves the choice and tracks it', async () => {
    const chatRepository = new InMemoryChatRepository({})
    const analytics = new InMemoryAnalytics()

    await makeSavePrivateReceipts({ ...chatPorts(chatRepository), analytics })(
      true,
      'pointer'
    )

    expect(await chatRepository.fetchPrivateReceipts()).toBe(true)
    expect(analytics.events[0]).toMatchObject({
      name: 'private_receipts_changed',
      isPrivate: true
    })
  })
})

describe('saveAutoplay', () => {
  it('saves the choice and tracks it; none before', async () => {
    const chatRepository = new InMemoryChatRepository({})
    const analytics = new InMemoryAnalytics()
    const ports = { ...chatPorts(chatRepository), analytics }
    expect(await makeFetchAutoplay(ports)()).toBeNull()

    await makeSaveAutoplay(ports)(false, 'pointer')

    expect(await makeFetchAutoplay(ports)()).toBe(false)
    expect(analytics.events[0]).toMatchObject({
      name: 'autoplay_changed',
      isAutoplay: false
    })
  })
})
