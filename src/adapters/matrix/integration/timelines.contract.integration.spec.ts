// Runs against the stack of e2e/docker: `e2e/scripts/start.sh` first.
import { describeTimelinesContract } from '@/application/ports/contracts/Timelines.contract'

import { type ChatUser } from './chatUsers'
import {
  makeLongRoom,
  makeNoisyRoom,
  readOnNewDevice,
  type LongRoom
} from './longRoom'
import { makeUnreadRoom } from './unreadRoom'

const RUN = String(Date.now())
const MESSAGES = 130
/** Out of reach of 10 pages of 30, with history above it. */
const FAR = 40

describe('MatrixTimelines', () => {
  let room: LongRoom | null = null
  let noisy: { roomId: string; firstId: string } | null = null
  const readers: ChatUser[] = []
  afterAll(() => {
    for (const reader of readers) reader.chat.stop()
  })

  // One room for the suite, a new device for each case: none of them starts
  // with a jump another case made
  describeTimelinesContract(async () => {
    room ??= await makeLongRoom(`timelines${RUN}`, MESSAGES, false)
    const reader =
      readers.length === 0 ? room.reader : await readOnNewDevice(room)
    readers.push(reader)
    noisy ??= await makeNoisyRoom(reader.chat.client, `noisy${RUN}`)
    return {
      unreadRoom: async kind => {
        const unread = await makeUnreadRoom(`${kind}${RUN}`, kind)
        readers.push(unread.reader)
        return { ...unread, port: unread.reader.chat.timelines }
      },
      noisyRoom: noisy,
      port: reader.chat.timelines,
      roomId: room.roomId,
      farId: room.ids[FAR] ?? '',
      latestId: room.ids.at(-1) ?? ''
    }
  })
})
