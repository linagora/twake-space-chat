// Runs against the stack of e2e/docker: `e2e/scripts/start.sh` first.
import { describeEncryptionContract } from '@/application/ports/contracts/Encryption.contract'

import { makeSharedRoom, startUser, waitFor, type ChatUser } from './chatUsers'

const RUN = String(Date.now())

describe('MatrixEncryption', () => {
  const users: ChatUser[] = []
  afterAll(() => {
    for (const user of users) user.chat.stop()
  })

  describeEncryptionContract(async () => {
    // A new user on every case: the account starts without any encryption
    const id = `${RUN}${String(users.length)}`
    const me = await startUser(`encryptioncontract${id}`)
    const other = await startUser(`encryptioncontractother${id}`)
    users.push(me, other)
    return {
      port: me.chat.encryption,
      currentDeviceId: me.chat.client.getDeviceId() ?? '',
      plainRoomId: await makeSharedRoom(me, other, false),
      encryptedRoomId: await makeSharedRoom(me, other, true),
      settle: waitFor
    }
  })
})
