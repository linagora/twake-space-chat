import {
  describeTimelinesContract,
  type UnreadKind,
  type UnreadRoom
} from '@/application/ports/contracts/Timelines.contract'
import { aMessage } from '@/test/builders'

import { InMemoryChatRepository } from './InMemoryChatRepository'

const ROOM = '!room:test'
const PAGES = 12
const PAGE = 30
const NOISY = '!noisy:test'

/** `count` messages from `first` on, oldest first. */
const messagesFrom = (
  first: number,
  count: number
): ReturnType<typeof aMessage>[] =>
  Array.from({ length: count }, (_, i) =>
    aMessage({ id: `$m${String(first + i)}`, sentAt: first + i })
  )

/**
 * 20 latest messages under older pages of 30; `read` is the index of what the
 * user read or wrote last, in the oldest-first order.
 */
const UNREAD: Record<UnreadKind, { pages: number; read: number }> = {
  held: { pages: 3, read: 3 * PAGE + 9 },
  receipt: { pages: 5, read: 2 * PAGE + 15 },
  own: { pages: 5, read: 2 * PAGE + 15 },
  never: { pages: 3, read: 0 },
  deep: { pages: 13, read: 5 }
}

function unreadRoom(kind: UnreadKind): Promise<UnreadRoom> {
  const { pages, read } = UNREAD[kind]
  const all = messagesFrom(0, pages * PAGE + 20).map((message, i) =>
    kind === 'own' && i === read ? { ...message, isOwn: true } : message
  )
  const port = new InMemoryChatRepository({
    messages: { [ROOM]: all.slice(pages * PAGE) },
    olderPages: {
      [ROOM]: Array.from({ length: pages }, (_, page) =>
        all.slice(page * PAGE, (page + 1) * PAGE)
      )
    }
  })
  port.readPoints.set(
    ROOM,
    kind === 'own' || kind === 'never' ? null : (all[read]?.id ?? '')
  )
  return Promise.resolve({
    port,
    roomId: ROOM,
    readPointId: all[read]?.id ?? '',
    firstUnreadId: all[read + 1]?.id ?? ''
  })
}

describe('InMemoryChatRepository as Timelines', () => {
  describeTimelinesContract(() => {
    // Twelve pages of 30 above the 20 latest messages: the message of the
    // second page is out of reach of the 10 pages a link read back before,
    // and has a page above it
    const olderPages = Array.from({ length: PAGES }, (_, page) =>
      messagesFrom(page * PAGE, PAGE)
    )
    const latest = messagesFrom(PAGES * PAGE, 20)
    const port = new InMemoryChatRepository({
      messages: { [ROOM]: latest, [NOISY]: [aMessage({ id: '$first' })] },
      olderPages: { [ROOM]: olderPages }
    })
    // The lines of a room are no message: 35 of them before the first one.
    // The fake keeps them apart from its messages, so it passes by
    // construction: only Synapse, with its filter of types, proves the page
    port.roomEvents[NOISY] = Array.from({ length: 35 }, (_, i) => ({
      id: `$line${String(i)}`,
      at: i,
      kind: 'joined' as const,
      actorId: '@a:test',
      actorName: 'A',
      targetId: '@a:test',
      targetName: 'A'
    }))
    return Promise.resolve({
      unreadRoom,
      port,
      noisyRoom: { roomId: NOISY, firstId: '$first' },
      roomId: ROOM,
      farId: '$m40',
      latestId: latest.at(-1)?.id ?? ''
    })
  })
})
