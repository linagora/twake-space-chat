import { InMemoryNotifier } from '@/adapters/memory/InMemoryNotifier'
import { type IncomingNotice } from '@/domain/notifications'
import { aMessage } from '@/test/builders'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { chatPorts } from '@/test/fakes/chatPorts'

import {
  makeFetchActivity,
  makeTellIncomingCall,
  makeWatchNotifications
} from './notifications'

/*
 * The notification schedule (need of Clément, 2026-11-20): the user chooses
 * when they are told, on every device (account data
 * `app.twake.chat.notification_schedule`). Outside it the tab shows no
 * notification of the browser and plays no sound, for a mention too, and a
 * call opens no window and does not ring, as « Do not disturb » does today
 * (D652). Unread counts, mentions and the Activity are as without it. The
 * schedule never turns « Do not disturb » (`.m.rule.master`) on: a module of
 * Synapse does that, in another change. A schedule that cannot be read never
 * silences anything.
 *
 * Only the clock of `Date` is frozen: the timers run, so the promises settle.
 */

const OFFICE = {
  enabled: true,
  timezone: 'Europe/Paris',
  days: [1, 2, 3, 4, 5],
  start: '09:00',
  end: '18:00'
}

// Mon 16/11/2026 10:00 Paris: within the office hours
const MONDAY_10 = '2026-11-16T09:00:00Z'
// Mon 16/11/2026 20:00 Paris: after them
const MONDAY_20 = '2026-11-16T19:00:00Z'
// Mon 16/11/2026 17:59 and 18:00 Paris: the last minute in, the first out
const MONDAY_1759 = '2026-11-16T16:59:00Z'
const MONDAY_18 = '2026-11-16T17:00:00Z'
// Sat 21/11/2026 03:00 Paris: out of any office hours
const SATURDAY_3 = '2026-11-21T02:00:00Z'

/** Freezes the clock of `Date` at that instant; every timer still runs. */
const clockAt = (iso: string): void => {
  jest.useFakeTimers({
    now: new Date(iso),
    doNotFake: [
      'hrtime',
      'nextTick',
      'performance',
      'queueMicrotask',
      'requestAnimationFrame',
      'cancelAnimationFrame',
      'requestIdleCallback',
      'cancelIdleCallback',
      'setImmediate',
      'clearImmediate',
      'setInterval',
      'clearInterval',
      'setTimeout',
      'clearTimeout'
    ]
  })
}

afterEach(() => {
  jest.useRealTimers()
})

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

const loud = { browser: true, sound: true, showText: true }

const setup = (
  schedule: typeof OFFICE | null = OFFICE
): {
  repository: InMemoryChatRepository
  notifier: InMemoryNotifier
} => {
  const repository = new InMemoryChatRepository({})
  repository.notificationSchedule = schedule
  const notifier = new InMemoryNotifier()
  notifier.preferences = loud
  makeWatchNotifications({ ...chatPorts(repository), notifier })({
    isRoomOnScreen: () => false,
    onOpen: () => undefined,
    assistantRequestText: 'wants an assistant'
  })
  return { repository, notifier }
}

describe('watchNotifications with a notification schedule', () => {
  it('outside the hours, tells nothing of a message: no notification, no sound', async () => {
    clockAt(MONDAY_20)
    const { repository, notifier } = setup()

    repository.emitIncoming(NOTICE)
    await flush()

    expect(notifier.shown).toEqual([])
    expect(notifier.sounds).toBe(0)
  })

  it('outside the hours, tells nothing of a mention nor of a direct message either', async () => {
    clockAt(SATURDAY_3)
    const { repository, notifier } = setup()

    repository.emitIncoming({ ...NOTICE, isMention: true })
    repository.emitIncoming({ ...NOTICE, messageId: '$2', isDirect: true })
    await flush()

    expect(notifier.shown).toEqual([])
    expect(notifier.sounds).toBe(0)
  })

  it('within the hours, tells a message as without a schedule', async () => {
    clockAt(MONDAY_10)
    const { repository, notifier } = setup()

    repository.emitIncoming(NOTICE)
    await flush()

    expect(notifier.shown).toEqual([
      { title: 'Bob · Release', body: 'shipping Friday', tag: '$1' }
    ])
    expect(notifier.sounds).toBe(1)
  })

  it('tells at any hour when the account has no schedule', async () => {
    clockAt(SATURDAY_3)
    const { repository, notifier } = setup(null)

    repository.emitIncoming(NOTICE)
    await flush()

    expect(notifier.shown.map(shown => shown.tag)).toEqual(['$1'])
    expect(notifier.sounds).toBe(1)
  })

  it('tells at any hour when the schedule is turned off', async () => {
    clockAt(SATURDAY_3)
    const { repository, notifier } = setup({ ...OFFICE, enabled: false })

    repository.emitIncoming(NOTICE)
    await flush()

    expect(notifier.shown.map(shown => shown.tag)).toEqual(['$1'])
    expect(notifier.sounds).toBe(1)
  })

  it('tells when the schedule cannot be read: never silenced by an error', async () => {
    clockAt(SATURDAY_3)
    const { repository, notifier } = setup()
    repository.fetchNotificationSchedule = () =>
      Promise.reject(new Error('offline'))

    repository.emitIncoming(NOTICE)
    await flush()

    expect(notifier.shown.map(shown => shown.tag)).toEqual(['$1'])
    expect(notifier.sounds).toBe(1)
  })

  it('tells when the time zone of the schedule does not exist', async () => {
    clockAt(SATURDAY_3)
    const { repository, notifier } = setup({
      ...OFFICE,
      timezone: 'Mars/Olympus'
    })

    repository.emitIncoming(NOTICE)
    await flush()

    expect(notifier.shown.map(shown => shown.tag)).toEqual(['$1'])
  })

  it('follows the clock of a tab left open: told at 17:59, quiet from 18:00', async () => {
    clockAt(MONDAY_1759)
    const { repository, notifier } = setup()

    repository.emitIncoming(NOTICE)
    await flush()
    jest.setSystemTime(new Date(MONDAY_18))
    repository.emitIncoming({ ...NOTICE, messageId: '$2' })
    await flush()

    expect(notifier.shown.map(shown => shown.tag)).toEqual(['$1'])
    expect(notifier.sounds).toBe(1)
  })

  it('a tab opened outside the hours speaks again once the hours begin', async () => {
    clockAt(MONDAY_20)
    const { repository, notifier } = setup()

    repository.emitIncoming(NOTICE)
    await flush()
    // Tue 17/11/2026 09:30 Paris
    jest.setSystemTime(new Date('2026-11-17T08:30:00Z'))
    repository.emitIncoming({ ...NOTICE, messageId: '$2' })
    await flush()

    expect(notifier.shown.map(shown => shown.tag)).toEqual(['$2'])
  })

  it('follows a schedule changed on another device, from the next message', async () => {
    clockAt(MONDAY_20)
    const { repository, notifier } = setup(null)

    repository.emitIncoming(NOTICE)
    await flush()
    repository.notificationSchedule = OFFICE
    repository.emitIncoming({ ...NOTICE, messageId: '$2' })
    await flush()
    repository.notificationSchedule = { ...OFFICE, enabled: false }
    repository.emitIncoming({ ...NOTICE, messageId: '$3' })
    await flush()

    expect(notifier.shown.map(shown => shown.tag)).toEqual(['$1', '$3'])
  })

  it('never turns « Do not disturb » on: the master rule stays off', async () => {
    clockAt(MONDAY_20)
    const { repository } = setup()
    const heard: boolean[] = []
    repository.subscribeDoNotDisturb(isOn => heard.push(isOn))
    const saveDoNotDisturb = jest.spyOn(repository, 'saveDoNotDisturb')

    repository.emitIncoming(NOTICE)
    await flush()

    expect(saveDoNotDisturb).not.toHaveBeenCalled()
    expect(heard).toEqual([])
    expect(await repository.fetchDoNotDisturb()).toBe(false)
  })
})

describe('the Activity outside the hours', () => {
  it('still lists a mention: the schedule silences, it does not hide', async () => {
    clockAt(MONDAY_20)
    const repository = new InMemoryChatRepository({})
    repository.notificationSchedule = OFFICE
    repository.activityMentions = [
      {
        roomId: '!a',
        roomName: 'Release',
        message: aMessage({ id: '$m', sentAt: Date.now() })
      }
    ]

    const activity = await makeFetchActivity(chatPorts(repository))()

    expect(activity.mentions.map(entry => entry.message.id)).toEqual(['$m'])
  })
})

describe('tellIncomingCall with a notification schedule', () => {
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

  /** Tells a call to an account whose schedule is `schedule`. */
  const ring = (
    schedule: typeof OFFICE | null,
    rules?: Partial<InMemoryChatRepository>
  ): InMemoryNotifier => {
    const repository = new InMemoryChatRepository({})
    repository.notificationSchedule = schedule
    Object.assign(repository, rules)
    const notifier = new InMemoryNotifier()
    // The ports of the account, as `createChatApp` holds them
    const deps = { notifier, ...chatPorts(repository) }
    makeTellIncomingCall(deps)(CALL)
    return notifier
  }

  it('outside the hours, neither notifies nor rings', async () => {
    clockAt(MONDAY_20)
    const notifier = ring(OFFICE)
    await flush()

    expect(notifier.shown).toEqual([])
    expect(notifier.isRinging).toBe(false)
  })

  it('within the hours, notifies and rings', async () => {
    clockAt(MONDAY_10)
    const notifier = ring(OFFICE)
    await flush()

    expect(notifier.shown).toHaveLength(1)
    expect(notifier.isRinging).toBe(true)
  })

  it('rings at any hour without a schedule', async () => {
    clockAt(SATURDAY_3)
    const notifier = ring(null)
    await flush()

    expect(notifier.isRinging).toBe(true)
  })

  it('rings when the schedule cannot be read: a call is never lost to an error', async () => {
    clockAt(SATURDAY_3)
    const notifier = ring(OFFICE, {
      fetchNotificationSchedule: () => Promise.reject(new Error('offline'))
    })
    await flush()

    expect(notifier.shown).toHaveLength(1)
    expect(notifier.isRinging).toBe(true)
  })
})
