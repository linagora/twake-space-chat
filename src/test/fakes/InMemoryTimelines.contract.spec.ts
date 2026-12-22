import { describeTimelinesContract } from '@/application/ports/contracts/Timelines.contract'
import { aMessage } from '@/test/builders'

import { InMemoryChatRepository } from './InMemoryChatRepository'

const ROOM = '!room:test'
const PAGES = 12
const PAGE = 30
const NOISY = '!noisy:test'

const messagesFrom = (
  first: number,
  count: number
): ReturnType<typeof aMessage>[] =>
  Array.from({ length: count }, (_, i) =>
    aMessage({ id: `$m${String(first + i)}`, sentAt: first + i })
  )

describe('InMemoryChatRepository as Timelines', () => {
  describeTimelinesContract(() => {
    const olderPages = Array.from({ length: PAGES }, (_, page) =>
      messagesFrom(page * PAGE, PAGE)
    )
    const latest = messagesFrom(PAGES * PAGE, 20)
    const port = new InMemoryChatRepository({
      messages: { [ROOM]: latest, [NOISY]: [aMessage({ id: '$first' })] },
      olderPages: { [ROOM]: olderPages }
    })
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
      port,
      noisyRoom: { roomId: NOISY, firstId: '$first' },
      roomId: ROOM,
      farId: '$m40',
      latestId: latest.at(-1)?.id ?? ''
    })
  })
})
