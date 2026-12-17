import { describeTimelinesContract } from '@/application/ports/contracts/Timelines.contract'

import { type ChatUser } from './chatUsers'
import {
  makeLongRoom,
  makeNoisyRoom,
  readOnNewDevice,
  type LongRoom
} from './longRoom'

const RUN = String(Date.now())
const MESSAGES = 130
const FAR = 40

describe('MatrixTimelines', () => {
  let room: LongRoom | null = null
  let noisy: { roomId: string; firstId: string } | null = null
  const readers: ChatUser[] = []
  afterAll(() => {
    for (const reader of readers) reader.chat.stop()
  })

  describeTimelinesContract(async () => {
    room ??= await makeLongRoom(`timelines${RUN}`, MESSAGES, false)
    const reader =
      readers.length === 0 ? room.reader : await readOnNewDevice(room)
    readers.push(reader)
    noisy ??= await makeNoisyRoom(reader.chat.client, `noisy${RUN}`)
    return {
      noisyRoom: noisy,
      port: reader.chat.timelines,
      roomId: room.roomId,
      farId: room.ids[FAR] ?? '',
      latestId: room.ids.at(-1) ?? ''
    }
  })
})
