import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { InMemoryChatRepository } from '@/adapters/memory/InMemoryChatRepository'
import { InMemoryNotifier } from '@/adapters/memory/InMemoryNotifier'
import { type IncomingNotice } from '@/domain/notifications'

import {
  makeFetchActivity,
  makeSaveNotificationDevice,
  makeWatchNotifications
} from './notifications'

const NOTICE: IncomingNotice = {
  roomId: '!a',
  roomName: 'Release',
  messageId: '$1',
  senderName: 'Bob',
  text: 'shipping Friday',
  isOwn: false,
  isDirect: false,
  isMention: false
}

const flush = (): Promise<void> => new Promise(resolve => setTimeout(resolve))

const setup = (): {
  chatRepository: InMemoryChatRepository
  notifier: InMemoryNotifier
  watch: (onScreen?: string) => () => void
} => {
  const chatRepository = new InMemoryChatRepository({})
  const notifier = new InMemoryNotifier()
  const watchNotifications = makeWatchNotifications({
    chatRepository,
    notifier
  })
  return {
    chatRepository,
    notifier,
    watch: onScreen =>
      watchNotifications({
        isRoomOnScreen: roomId => roomId === onScreen,
        onOpen: () => undefined
      })
  }
}

describe('watchNotifications', () => {
  it('shows a message of a room the user is not looking at, once per message', async () => {
    const { chatRepository, notifier, watch } = setup()
    watch()

    chatRepository.emitIncoming(NOTICE)
    await flush()

    expect(notifier.shown).toEqual([
      { title: 'Bob · Release', body: 'shipping Friday', tag: '$1' }
    ])
  })

  it('shows who wrote but not the text, when the user hides it', async () => {
    const { chatRepository, notifier, watch } = setup()
    notifier.preferences = { browser: true, sound: false, showText: false }
    watch()

    chatRepository.emitIncoming(NOTICE)
    await flush()

    expect(notifier.shown).toEqual([
      { title: 'Bob · Release', body: '', tag: '$1' }
    ])
  })

  it('stays quiet for the room on screen, and after it stopped', async () => {
    const { chatRepository, notifier, watch } = setup()
    const stop = watch('!a')

    chatRepository.emitIncoming(NOTICE)
    await flush()
    stop()
    chatRepository.emitIncoming({ ...NOTICE, roomId: '!b' })
    await flush()

    expect(notifier.shown).toEqual([])
  })

  it('tells a mention in a muted room, not another message there', async () => {
    const { chatRepository, notifier, watch } = setup()
    chatRepository.flags.set('!a', {
      notificationLevel: 'mentions',
      isMarkedUnread: false,
      tag: null
    })
    watch()

    chatRepository.emitIncoming(NOTICE)
    chatRepository.emitIncoming({ ...NOTICE, messageId: '$2', isMention: true })
    await flush()

    expect(notifier.shown.map(shown => shown.tag)).toEqual(['$2'])
  })

  it('opens the room of a clicked notification, until it stopped', () => {
    const chatRepository = new InMemoryChatRepository({})
    const notifier = new InMemoryNotifier()
    const opened: string[] = []
    const stop = makeWatchNotifications({ chatRepository, notifier })({
      isRoomOnScreen: () => false,
      onOpen: roomId => opened.push(roomId)
    })

    // Shown by this tab, another one, or the push worker with the tab closed
    notifier.emitOpen('!a')
    stop()
    notifier.emitOpen('!b')

    expect(opened).toEqual(['!a'])
  })

  it('plays the sound only when the user chose it', async () => {
    const { chatRepository, notifier, watch } = setup()
    notifier.preferences = { browser: false, sound: true, showText: true }
    watch()

    chatRepository.emitIncoming(NOTICE)
    await flush()

    expect(notifier.shown).toEqual([])
    expect(notifier.sounds).toBe(1)
  })
})

describe('saveNotificationDevice', () => {
  it('asks the permission when switching browser notifications on', async () => {
    const notifier = new InMemoryNotifier()
    const save = makeSaveNotificationDevice({
      notifier,
      analytics: new InMemoryAnalytics()
    })

    const granted = await save(
      { browser: true, sound: false, showText: true },
      'pointer'
    )
    notifier.permission = 'default'
    notifier.answer = 'denied'
    const refused = await save(
      { browser: true, sound: true, showText: true },
      'pointer'
    )

    expect(granted.preferences.browser).toBe(true)
    expect(refused).toEqual({
      preferences: { browser: false, sound: true, showText: true },
      permission: 'denied'
    })
  })
})

describe('fetchActivity', () => {
  it('lists the followed threads of the rooms', async () => {
    const chatRepository = new InMemoryChatRepository({
      rooms: [
        {
          id: '!a',
          name: 'A',
          kind: 'discussion',
          isSpace: false,
          postPowerLevel: 0,
          parentSpaceIds: []
        }
      ],
      threads: {
        '!a': [
          {
            threadId: '$t',
            title: 'Plan',
            replyCount: 2,
            lastReply: null,
            unread: { unreadCount: 1, mentionCount: 0 },
            isParticipating: true
          }
        ]
      }
    })

    const activity = await makeFetchActivity({ chatRepository })()

    expect(activity.threads).toEqual([
      expect.objectContaining({ roomId: '!a', roomName: 'A' })
    ])
    expect(activity.mentions).toEqual([])
  })
})
