import { describeTimelinesContract } from '@/application/ports/contracts/Timelines.contract'
import { aMessage } from '@/test/builders'

import { InMemoryChatRepository } from './InMemoryChatRepository'

const ROOM = '!room:test'
const PAGES = 12
const PAGE = 30

/** `count` messages from `first` on, oldest first. */
const messagesFrom = (
  first: number,
  count: number
): ReturnType<typeof aMessage>[] =>
  Array.from({ length: count }, (_, i) =>
    aMessage({ id: `$m${String(first + i)}`, sentAt: first + i })
  )

describe('InMemoryChatRepository as Timelines', () => {
  describeTimelinesContract(() => {
    // Twelve pages of 30 above the 20 latest messages: the message of the
    // second page is out of reach of the 10 pages a link read back before,
    // and has a page above it
    const olderPages = Array.from({ length: PAGES }, (_, page) =>
      messagesFrom(page * PAGE, PAGE)
    )
    const latest = messagesFrom(PAGES * PAGE, 20)
    return Promise.resolve({
      port: new InMemoryChatRepository({
        messages: { [ROOM]: latest },
        olderPages: { [ROOM]: olderPages }
      }),
      roomId: ROOM,
      farId: '$m40',
      latestId: latest.at(-1)?.id ?? ''
    })
  })
})
