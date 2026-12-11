/** @jest-environment jsdom */
import { act, waitFor } from '@testing-library/react'

import { aRoom } from '@/test/builders'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { renderInChatApp, stubMediaBrowser } from '@/test/renderInChatApp'

import { LiveUpdates } from './LiveUpdates'

// A room muted for a while (Clément, 2026-12-10): when the end has passed, any
// open client sets the room back to « All messages » and drops the end, also
// at start when it has passed already. LiveUpdates is the one every open
// screen mounts.

const ROOM = '!muted:localhost'
const OTHER = '!other:localhost'
const ALL_OFF = {
  followAllThreads: false,
  badgeEveryMessage: false,
  desktop: true,
  mobile: true,
  suppressRoomMention: false
}

async function setup(muteUntil: number): Promise<InMemoryChatRepository> {
  stubMediaBrowser()
  const repository = new InMemoryChatRepository({
    rooms: [
      aRoom({ id: ROOM, name: 'Muted' }),
      aRoom({ id: OTHER, name: 'Other' })
    ],
    infos: [ROOM, OTHER].map(roomId => ({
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
  await repository.saveNotificationLevel(ROOM, 'mentions')
  await repository.saveRoomNotificationPrefs(ROOM, { ...ALL_OFF, muteUntil })
  await repository.saveNotificationLevel(OTHER, 'none')
  renderInChatApp(<LiveUpdates />, repository)
  return repository
}

describe('a room muted for a while, with a screen open', () => {
  it('is set back to « All messages » at start when its end has passed', async () => {
    const repository = await setup(Date.now() - 60_000)

    await waitFor(async () => {
      expect((await repository.fetchRoomFlags(ROOM)).notificationLevel).toBe(
        'all'
      )
    })
    expect((await repository.fetchRoomFlags(ROOM)).muteUntil).toBeUndefined()
  })

  it('is set back when the end passes while the screen stays open', async () => {
    // The end is passed by the fake clock, not raced against a slow machine.
    jest.useFakeTimers({
      now: new Date(2026, 5, 15, 12, 0),
      doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask']
    })
    try {
      const repository = await setup(Date.now() + 400)
      await act(() => jest.advanceTimersByTimeAsync(399))
      expect((await repository.fetchRoomFlags(ROOM)).notificationLevel).toBe(
        'mentions'
      )

      await act(() => jest.advanceTimersByTimeAsync(1))

      await waitFor(async () => {
        expect((await repository.fetchRoomFlags(ROOM)).notificationLevel).toBe(
          'all'
        )
      })
      expect((await repository.fetchRoomFlags(ROOM)).muteUntil).toBeUndefined()
    } finally {
      jest.useRealTimers()
    }
  })

  it('stays muted while its end is far', async () => {
    const repository = await setup(Date.now() + 3_600_000)

    await new Promise(resolve => setTimeout(resolve, 300))

    expect((await repository.fetchRoomFlags(ROOM)).notificationLevel).toBe(
      'mentions'
    )
  })

  it('leaves a room muted until turned back on as it was', async () => {
    const repository = await setup(Date.now() - 60_000)

    await waitFor(async () => {
      expect((await repository.fetchRoomFlags(ROOM)).notificationLevel).toBe(
        'all'
      )
    })
    expect((await repository.fetchRoomFlags(OTHER)).notificationLevel).toBe(
      'none'
    )
  })
})
