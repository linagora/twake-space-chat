// Runs against the stack of e2e/docker: `e2e/scripts/start.sh` first.
import { describeMessageSenderContract } from '@/application/ports/contracts/MessageSender.contract'

import { makeSharedRoom, startUser, waitFor, type ChatUser } from './chatUsers'

const RUN = String(Date.now())

describe('MatrixMessageSender', () => {
  const users: ChatUser[] = []
  afterAll(() => {
    for (const user of users) user.chat.stop()
  })

  describeMessageSenderContract(async () => {
    const id = `${RUN}${String(users.length)}`
    const me = await startUser(`sender${id}`)
    const other = await startUser(`senderother${id}`)
    users.push(me, other)
    return {
      messageSender: me.chat.messageSender,
      timelines: me.chat.timelines,
      chatRepository: me.chat.repository,
      roomId: await makeSharedRoom(me, other, false),
      settle: waitFor
    }
  })
})
