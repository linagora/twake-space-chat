// Runs against the stack of e2e/docker: `e2e/scripts/start.sh` first.
// The signalling is real (Synapse, MatrixRTC, the token service of ToM, D30).
import { describeCallsContract } from '@/application/ports/contracts/Calls.contract'

import { makeSharedRoom, startUser, waitFor, type ChatUser } from './chatUsers'
import { MatrixCalls } from '../MatrixCalls'

const RUN = String(Date.now())
const FOCUS = 'http://127.0.0.1:3001/_twake/v1/video_call'

describe('MatrixCalls', () => {
  const users: ChatUser[] = []
  afterAll(() => {
    for (const user of users) user.chat.stop()
  })

  describeCallsContract(async () => {
    const id = `${RUN}${String(users.length)}`
    const me = await startUser(`callscontract${id}`)
    const other = await startUser(`callscontractother${id}`)
    users.push(me, other)
    return {
      port: new MatrixCalls(me.chat.client, () => Promise.resolve(FOCUS)),
      userId: me.chat.client.getUserId() ?? '',
      roomId: await makeSharedRoom(me, other, false),
      encryptedRoomId: await makeSharedRoom(me, other, true),
      unknownRoomId: `!nowhere${id}:localhost`,
      focusUrl: FOCUS,
      settle: waitFor
    }
  })
})
