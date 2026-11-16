// Runs against the stack of e2e/docker: `e2e/scripts/start.sh` first.
import { describeChatRepositoryContract } from '@/application/ports/contracts/ChatRepository.contract'

import { makeSharedRoom, startUser, waitFor, type ChatUser } from './chatUsers'

const RUN = String(Date.now())

describe('MatrixChatRepository', () => {
  const users: ChatUser[] = []
  afterAll(() => {
    for (const user of users) user.chat.stop()
  })

  describeChatRepositoryContract(async () => {
    const id = `${RUN}${String(users.length)}`
    const me = await startUser(`repository${id}`)
    const other = await startUser(`repositoryother${id}`)
    users.push(me, other)
    return {
      chatRepository: me.chat.repository,
      messageSender: me.chat.messageSender,
      timelines: me.chat.timelines,
      roomId: await makeSharedRoom(me, other, false),
      settle: waitFor
    }
  })
})
