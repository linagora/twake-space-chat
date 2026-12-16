import { type MatrixClient } from 'matrix-js-sdk'

import { MatrixPresence } from '@/adapters/matrix/MatrixPresence'
import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { makeMarkRoomAsRead } from '@/application/useCases/markRoomAsRead'
import { InMemoryCalls } from '@/test/fakes/InMemoryCalls'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryPresence } from '@/test/fakes/InMemoryPresence'
import { InMemoryPushPusher } from '@/test/fakes/InMemoryPush'
import { chatPorts } from '@/test/fakes/chatPorts'

import { type MatrixServices } from './matrixSession'
import { quietServices } from './supervisedServices'

// D944: a supervised bot account is read only. Whatever the screens or the
// use cases ask, the account sends no read receipt, no typing notice, no
// presence, registers no web push and never rings. Reads go through.
const ROOM = '!room:test'
const SUBSCRIPTION = { endpoint: 'https://push.test/x', p256dh: 'k', auth: 'a' }
const CONFIG = { vapidPublicKey: 'v', gatewayUrl: 'https://g.test', appId: 'a' }
const CONTENT = {
  lang: 'en',
  body: 'b',
  showText: true,
  ringsCalls: true
} as Parameters<InMemoryPushPusher['save']>[2]

// What the guard needs of the services: it answers for the ports it silences
type QuietPorts = Pick<
  MatrixServices,
  'chatRepository' | 'timelines' | 'presence' | 'pushPusher' | 'calls'
>

interface Ports {
  chatRepository: InMemoryChatRepository
  timelines: InMemoryChatRepository
  presence: InMemoryPresence
  pushPusher: InMemoryPushPusher
  calls: InMemoryCalls
}

function fakes(): {
  repository: InMemoryChatRepository
  presence: InMemoryPresence
  pusher: InMemoryPushPusher
  calls: InMemoryCalls
  quiet: QuietPorts
} {
  const repository = new InMemoryChatRepository({
    readStates: [
      {
        roomId: ROOM,
        main: { unreadCount: 1, mentionCount: 0, latestEventId: '$main' },
        threads: []
      }
    ]
  })
  const presence = new InMemoryPresence()
  const pusher = new InMemoryPushPusher()
  const calls = new InMemoryCalls()
  const ports: Ports = {
    chatRepository: repository,
    timelines: repository,
    presence,
    pushPusher: pusher,
    calls
  }
  return { repository, presence, pusher, calls, quiet: quietServices(ports) }
}

describe('the services of a supervised account', () => {
  it('sends no read receipt and resolves', async () => {
    const { quiet, repository } = fakes()

    const result = await quiet.chatRepository.saveReadReceipts(ROOM, [
      { threadId: 'main', eventId: '$e' }
    ])

    expect(result).toEqual({ ok: true })
    expect(repository.savedReadReceipts).toEqual([])
  })

  it('marks a room as read without a receipt: the use case resolves', async () => {
    const { quiet, repository } = fakes()
    const markRoomAsRead = makeMarkRoomAsRead({
      ...chatPorts(repository),
      chatRepository: quiet.chatRepository,
      analytics: new InMemoryAnalytics()
    })

    const result = await markRoomAsRead(ROOM, 'pointer')

    expect(result).toEqual({ ok: true })
    expect(repository.savedReadReceipts).toEqual([])
  })

  it('sends no typing notice', async () => {
    const { quiet, repository } = fakes()

    await quiet.timelines.saveTyping(ROOM, true, 5000)

    expect(repository.typingNotices).toEqual([])
  })

  it('sets no presence, status, preset or do-not-disturb', async () => {
    const { quiet, presence } = fakes()

    await quiet.presence.saveStatus('Away', 'away')
    await quiet.presence.savePreset('dnd')
    await quiet.presence.syncDoNotDisturb(true)

    expect(presence.saved).toEqual([])
    expect(presence.presets).toEqual([])
    expect(presence.dndSyncs).toEqual([])
  })

  it('answers a status and a preset as saved, so that no screen shows an error', async () => {
    const { quiet } = fakes()

    expect(await quiet.presence.saveStatus('Away', 'away')).toEqual({
      ok: true
    })
    expect(await quiet.presence.savePreset('dnd')).toEqual({ ok: true })
  })

  it('keeps no focus heartbeat', () => {
    const { quiet, presence } = fakes()
    const subscribeFocus = jest.spyOn(presence, 'subscribeFocus')

    quiet.presence.subscribeFocus()()

    expect(subscribeFocus).not.toHaveBeenCalled()
  })

  it('registers and removes no web push', async () => {
    const { quiet, pusher } = fakes()
    const save = jest.spyOn(pusher, 'save')
    const remove = jest.spyOn(pusher, 'remove')

    await quiet.pushPusher.save(SUBSCRIPTION, CONFIG, CONTENT)
    await quiet.pushPusher.remove(SUBSCRIPTION, CONFIG)

    expect(save).not.toHaveBeenCalled()
    expect(remove).not.toHaveBeenCalled()
    expect(pusher.pushers.size).toBe(0)
  })

  it('never rings: no ring is read from the rooms', async () => {
    const { quiet, calls } = fakes()
    calls.rung.add('!ringing:test')

    expect(await calls.fetchRings()).toHaveLength(1)
    expect(await quiet.calls.fetchRings()).toEqual([])
  })

  it('still reads: who types, presence of others, the calls going on', async () => {
    const { quiet, repository, presence, calls } = fakes()
    repository.typingPeople.set(ROOM, [{ userId: '@x:test', name: 'X' }])
    presence.statuses.set('@x:test', 'In a meeting')
    calls.rung.add('!ringing:test')

    expect(await quiet.timelines.fetchTypingPeople(ROOM)).toEqual([
      { userId: '@x:test', name: 'X' }
    ])
    expect(await quiet.presence.fetchStatus('@x:test')).toBe('In a meeting')
    expect(await quiet.calls.fetchActiveCallRoomIds()).toEqual(
      await calls.fetchActiveCallRoomIds()
    )
  })
})

describe('the presence of a supervised account, listened to', () => {
  beforeEach(() => {
    jest.useFakeTimers()
  })
  afterEach(() => {
    jest.useRealTimers()
  })

  it('never keeps the account online: no presence is sent while a screen listens', async () => {
    const setPresence = jest.fn(() => Promise.resolve())
    // eslint-disable-next-line no-restricted-syntax -- a stub of the calls used
    const client = {
      getUserId: () => '@bot.alice.hermes:test',
      getPresence: () => Promise.resolve({ status_msg: '' }),
      setPresence
    } as unknown as MatrixClient
    const { quiet } = fakes()
    const presence = quietServices({
      ...quiet,
      presence: new MatrixPresence(client)
    }).presence

    const stop = presence.subscribe(() => undefined)
    await jest.advanceTimersByTimeAsync(5 * 60 * 1000)
    stop()

    expect(setPresence).not.toHaveBeenCalled()
  })
})
