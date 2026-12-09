import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { InMemoryNotifier } from '@/adapters/memory/InMemoryNotifier'
import { type IncomingNotice } from '@/domain/notifications'
import { aRoom, aThread } from '@/test/builders'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { chatPorts } from '@/test/fakes/chatPorts'

import {
  makeFetchActivity,
  makeSaveDoNotDisturb,
  makeSaveNotificationDevice,
  makeTellIncomingCall,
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
    ...chatPorts(chatRepository),
    notifier
  })
  return {
    ...chatPorts(chatRepository),
    notifier,
    watch: onScreen =>
      watchNotifications({
        isRoomOnScreen: roomId => roomId === onScreen,
        onOpen: () => undefined,
        assistantRequestText: 'wants an assistant'
      })
  }
}

describe('watchNotifications', () => {
  it('tells a request to bring an assistant in with its own words, even with the text hidden', async () => {
    const { chatRepository, notifier, watch } = setup()
    watch()

    chatRepository.emitIncoming({
      ...NOTICE,
      text: '',
      isDirect: true,
      isMention: true,
      isAssistantRequest: true
    })
    await flush()

    expect(notifier.shown).toEqual([
      { title: 'Bob', body: 'wants an assistant', tag: '$1' }
    ])
  })

  it('shows a message of a room the user is not looking at, once per message', async () => {
    const { chatRepository, notifier, watch } = setup()
    watch()

    chatRepository.emitIncoming(NOTICE)
    await flush()

    expect(notifier.shown).toEqual([
      { title: 'Bob · Release', body: 'shipping Friday', tag: '$1' }
    ])
  })

  it('says the space of the room inside Twake Space (D114)', async () => {
    const chatRepository = new InMemoryChatRepository({})
    const notifier = new InMemoryNotifier()
    makeWatchNotifications({ ...chatPorts(chatRepository), notifier })({
      isRoomOnScreen: () => false,
      onOpen: () => undefined,
      spaceOf: roomId => (roomId === NOTICE.roomId ? '!space' : undefined)
    })

    chatRepository.emitIncoming(NOTICE)
    await flush()

    expect(notifier.shown).toEqual([
      {
        title: 'Bob · Release',
        body: 'shipping Friday',
        tag: '$1',
        spaceId: '!space'
      }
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

  it('plays the sound of a room not on screen, whatever the visibility of the page (D240)', async () => {
    const { chatRepository, notifier, watch } = setup()
    notifier.preferences = { browser: true, sound: true, showText: true }
    watch('!b')

    chatRepository.emitIncoming(NOTICE)
    await flush()

    expect(notifier.sounds).toBe(1)
  })

  it('plays no sound for the room on screen (D240)', async () => {
    const { chatRepository, notifier, watch } = setup()
    notifier.preferences = { browser: true, sound: true, showText: true }
    watch('!a')

    chatRepository.emitIncoming(NOTICE)
    await flush()

    expect(notifier.sounds).toBe(0)
  })

  it('leaves the notification to the worker of a hidden page, and still plays the sound (D240)', async () => {
    const chatRepository = new InMemoryChatRepository({})
    const notifier = new InMemoryNotifier()
    notifier.preferences = { browser: true, sound: true, showText: true }
    makeWatchNotifications({ ...chatPorts(chatRepository), notifier })({
      isRoomOnScreen: () => false,
      isShownByWorker: () => true,
      onOpen: () => undefined
    })

    chatRepository.emitIncoming(NOTICE)
    await flush()

    expect(notifier.shown).toEqual([])
    expect(notifier.sounds).toBe(1)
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
    const stop = makeWatchNotifications({
      ...chatPorts(chatRepository),
      notifier
    })({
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

  // The bug: no badge for a thread the user does not follow, but a sound
  // when a reply arrives (D60: tell only what the badge counts)
  it('neither shows nor sounds a reply in a thread the user does not follow', async () => {
    const { chatRepository, notifier, watch } = setup()
    notifier.preferences = { browser: true, sound: true, showText: true }
    watch()

    chatRepository.emitIncoming({
      ...NOTICE,
      thread: { isFollowing: false, isMuted: false }
    })
    // A followed thread still tells: the silence above is the thread's
    chatRepository.emitIncoming({
      ...NOTICE,
      messageId: '$2',
      thread: { isFollowing: true, isMuted: false }
    })
    await flush()

    expect(notifier.shown).toEqual([expect.objectContaining({ tag: '$2' })])
    expect(notifier.sounds).toBe(1)
  })
})

/*
 * « Do not disturb » is the master push rule of the account (Clément,
 * 2026-11-10): while it is on, the tab tells nothing either, whatever the
 * room, the mention or the device settings; the server pushes nothing.
 */
describe('watchNotifications in « Do not disturb »', () => {
  const loud = { browser: true, sound: true, showText: true }

  it('tells nothing of a message of a room not on screen: no notification, no sound', async () => {
    const { chatRepository, notifier, watch } = setup()
    notifier.preferences = loud
    await chatRepository.saveDoNotDisturb(true)
    watch()

    chatRepository.emitIncoming(NOTICE)
    await flush()

    expect(notifier.shown).toEqual([])
    expect(notifier.sounds).toBe(0)
  })

  it('tells nothing of a mention, nor of a request to bring an assistant in', async () => {
    const { chatRepository, notifier, watch } = setup()
    notifier.preferences = loud
    await chatRepository.saveDoNotDisturb(true)
    watch()

    chatRepository.emitIncoming({ ...NOTICE, isMention: true })
    chatRepository.emitIncoming({
      ...NOTICE,
      messageId: '$2',
      isDirect: true,
      isMention: true,
      isAssistantRequest: true
    })
    await flush()

    expect(notifier.shown).toEqual([])
    expect(notifier.sounds).toBe(0)
  })

  it('goes quiet as soon as another device turns it on, and speaks again once off', async () => {
    const { chatRepository, notifier, watch } = setup()
    notifier.preferences = loud
    watch()

    chatRepository.changeDoNotDisturbElsewhere(true)
    chatRepository.emitIncoming(NOTICE)
    await flush()
    expect(notifier.shown).toEqual([])
    expect(notifier.sounds).toBe(0)

    chatRepository.changeDoNotDisturbElsewhere(false)
    chatRepository.emitIncoming({ ...NOTICE, messageId: '$2' })
    await flush()
    expect(notifier.shown.map(shown => shown.tag)).toEqual(['$2'])
    expect(notifier.sounds).toBe(1)
  })
})

describe('tellIncomingCall', () => {
  const CALL = {
    roomId: '!a',
    title: 'Bob',
    body: 'is calling you',
    answerLabel: 'Join the call',
    declineLabel: 'Decline',
    ring: { eventId: '$ring', until: 1000 },
    isOnScreen: false,
    isInCall: false
  }

  /** The push rules of an account, « Do not disturb » off unless asked. */
  const rulesOf = (doNotDisturb = false): InMemoryChatRepository => {
    const rules = new InMemoryChatRepository({})
    rules.changeDoNotDisturbElsewhere(doNotDisturb)
    return rules
  }

  it('notifies and rings until the ring ends', async () => {
    const notifier = new InMemoryNotifier()
    const stop = makeTellIncomingCall({
      notifier,
      notificationRules: rulesOf()
    })(CALL)
    await flush()

    expect(notifier.shown).toEqual([
      {
        title: 'Bob',
        body: 'is calling you',
        tag: 'call:!a',
        answerLabel: 'Join the call',
        declineLabel: 'Decline',
        ring: { eventId: '$ring', until: 1000 }
      }
    ])
    expect(notifier.isRinging).toBe(true)

    stop()
    await flush()

    expect(notifier.shown).toEqual([])
    expect(notifier.isRinging).toBe(false)
  })

  it('only rings on screen, and only notifies during another call', async () => {
    const notifier = new InMemoryNotifier()
    const tell = makeTellIncomingCall({
      notifier,
      notificationRules: rulesOf()
    })

    tell({ ...CALL, isOnScreen: true })
    await flush()
    expect(notifier.shown).toEqual([])
    expect(notifier.isRinging).toBe(true)

    const other = new InMemoryNotifier()
    makeTellIncomingCall({ notifier: other, notificationRules: rulesOf() })({
      ...CALL,
      isInCall: true
    })
    await flush()
    expect(other.shown).toHaveLength(1)
    expect(other.isRinging).toBe(false)
  })

  it('says the space of the room, which Twake Space opens (D114)', async () => {
    const notifier = new InMemoryNotifier()

    makeTellIncomingCall({ notifier, notificationRules: rulesOf() })({
      ...CALL,
      spaceId: '!space'
    })
    await flush()

    expect(notifier.shown).toEqual([
      {
        title: 'Bob',
        body: 'is calling you',
        tag: 'call:!a',
        answerLabel: 'Join the call',
        declineLabel: 'Decline',
        ring: { eventId: '$ring', until: 1000 },
        spaceId: '!space'
      }
    ])
  })

  it('does not notify when browser notifications are off', async () => {
    const notifier = new InMemoryNotifier()
    notifier.preferences = { ...notifier.preferences, browser: false }

    makeTellIncomingCall({ notifier, notificationRules: rulesOf() })(CALL)
    await flush()

    expect(notifier.shown).toEqual([])
    expect(notifier.isRinging).toBe(true)
  })

  // « Do not disturb » is the master push rule (Clément, 2026-11-10)
  it('in « Do not disturb », neither notifies nor rings', async () => {
    const notifier = new InMemoryNotifier()

    makeTellIncomingCall({ notifier, notificationRules: rulesOf(true) })(CALL)
    await flush()

    expect(notifier.shown).toEqual([])
    expect(notifier.isRinging).toBe(false)
  })

  it('in « Do not disturb », stays silent on screen and during another call too', async () => {
    const notifier = new InMemoryNotifier()
    const tell = makeTellIncomingCall({
      notifier,
      notificationRules: rulesOf(true)
    })

    tell({ ...CALL, isOnScreen: true })
    tell({ ...CALL, roomId: '!b', isInCall: true })
    await flush()

    expect(notifier.shown).toEqual([])
    expect(notifier.isRinging).toBe(false)
  })

  // D652: a call is never lost to an error
  it('rings and notifies when the rule cannot be read', async () => {
    const notifier = new InMemoryNotifier()

    makeTellIncomingCall({
      notifier,
      notificationRules: {
        fetchDoNotDisturb: () => Promise.reject(new Error('offline'))
      }
    })(CALL)
    await flush()

    expect(notifier.shown).toHaveLength(1)
    expect(notifier.isRinging).toBe(true)
  })

  it('stopped before it could ring, never rings', async () => {
    const notifier = new InMemoryNotifier()

    const stop = makeTellIncomingCall({
      notifier,
      notificationRules: rulesOf()
    })(CALL)
    stop()
    await flush()

    expect(notifier.shown).toEqual([])
    expect(notifier.isRinging).toBe(false)
  })
})

describe('saveDoNotDisturb', () => {
  it('turns the master rule of the account on, then off', async () => {
    const notificationRules = new InMemoryChatRepository({})
    const save = makeSaveDoNotDisturb({ notificationRules })

    expect(await save(true, 'pointer')).toEqual({ ok: true })
    expect(await notificationRules.fetchDoNotDisturb()).toBe(true)

    expect(await save(false, 'keyboard')).toEqual({ ok: true })
    expect(await notificationRules.fetchDoNotDisturb()).toBe(false)
  })

  it('says why when the server refuses, the rule unchanged', async () => {
    const notificationRules = new InMemoryChatRepository({})
    notificationRules.failsDoNotDisturb = true
    const save = makeSaveDoNotDisturb({ notificationRules })

    expect(await save(true, 'pointer')).toEqual({
      ok: false,
      error: 'request_failed'
    })
    expect(await notificationRules.fetchDoNotDisturb()).toBe(false)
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
      preferences: { browser: true, sound: true, showText: true },
      permission: 'denied'
    })
  })

  it('keeps the wish of the user when the browser refuses, so that unblocking later turns it on', async () => {
    const notifier = new InMemoryNotifier()
    notifier.permission = 'default'
    notifier.answer = 'denied'
    const analytics = new InMemoryAnalytics()
    const save = makeSaveNotificationDevice({ notifier, analytics })

    await save({ browser: true, sound: false, showText: true }, 'pointer')

    expect(notifier.preferences.browser).toBe(true)
    expect(analytics.events).toContainEqual(
      expect.objectContaining({
        name: 'notification_device_changed',
        browser: true,
        permission: 'denied'
      })
    )
  })

  it('keeps a wish switched off, whatever the permission', async () => {
    const notifier = new InMemoryNotifier()
    notifier.permission = 'granted'
    const save = makeSaveNotificationDevice({
      notifier,
      analytics: new InMemoryAnalytics()
    })

    const off = await save(
      { browser: false, sound: false, showText: true },
      'pointer'
    )

    expect(off.preferences.browser).toBe(false)
    expect(notifier.preferences.browser).toBe(false)
  })

  it('does not ask the permission when the wish is switched off', async () => {
    const notifier = new InMemoryNotifier()
    notifier.permission = 'default'
    notifier.answer = 'granted'
    const save = makeSaveNotificationDevice({
      notifier,
      analytics: new InMemoryAnalytics()
    })

    const off = await save(
      { browser: false, sound: false, showText: true },
      'pointer'
    )

    expect(off.permission).toBe('default')
    expect(notifier.permission).toBe('default')
    expect(notifier.preferences.browser).toBe(false)
  })
})

describe('fetchActivity', () => {
  it('lists the followed threads of the rooms', async () => {
    const chatRepository = new InMemoryChatRepository({
      rooms: [aRoom({ id: '!a', name: 'A' })],
      threads: {
        '!a': [
          aThread({
            threadId: '$t',
            title: 'Plan',
            replyCount: 2,
            lastReply: null,
            unread: { unreadCount: 1, mentionCount: 0 }
          })
        ]
      }
    })

    const activity = await makeFetchActivity({ ...chatPorts(chatRepository) })()

    expect(activity.threads).toEqual([
      expect.objectContaining({ roomId: '!a', roomName: 'A' })
    ])
    expect(activity.mentions).toEqual([])
  })

  it('lists the missed calls, none from before a chat was deleted', async () => {
    const chatRepository = new InMemoryChatRepository({ rooms: [] })
    const missed = {
      roomId: '!a',
      roomName: 'A',
      eventId: '$old',
      callerId: '@bob:x',
      callerName: 'Bob',
      callerAvatarUrl: null,
      calledAt: 1000,
      canCallBack: false
    }
    chatRepository.activityMissedCalls = [
      missed,
      { ...missed, eventId: '$new', calledAt: 3000 }
    ]
    chatRepository.deletedChats = { '!a': { before_ts: 2000 } }

    const activity = await makeFetchActivity({ ...chatPorts(chatRepository) })()

    expect(activity.missedCalls.map(call => call.eventId)).toEqual(['$new'])
  })
})
