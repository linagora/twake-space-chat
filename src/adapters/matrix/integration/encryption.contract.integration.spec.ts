import { describeEncryptionContract } from '@/application/ports/contracts/Encryption.contract'

import { makeSharedRoom, startUser, waitFor, type ChatUser } from './chatUsers'

const RUN = String(Date.now())

describe('MatrixEncryption', () => {
  const users: ChatUser[] = []
  afterAll(() => {
    for (const user of users) user.chat.stop()
  })

  describeEncryptionContract(async () => {
    const id = `${RUN}${String(users.length)}`
    const me = await startUser(`encryptioncontract${id}`)
    const other = await startUser(`encryptioncontractother${id}`)
    users.push(me, other)
    return {
      port: me.chat.encryption,
      currentDeviceId: me.chat.client.getDeviceId() ?? '',
      plainRoomId: await makeSharedRoom(me, other, false),
      encryptedRoomId: await makeSharedRoom(me, other, true),
      settle: waitFor,
      otherMember: {
        userId: other.chat.client.getUserId() ?? '',
        deviceId: other.chat.client.getDeviceId() ?? '',
        publishIdentity: async () => {
          const encryption = other.chat.encryption
          const set = await encryption.saveRecoverySetup(
            await encryption.createRecoveryKey()
          )
          if (!set.ok) throw new Error(set.error)
          const masterKey = await other.chat.client
            .getCrypto()
            ?.getCrossSigningKeyId()
          if (!masterKey) throw new Error('No master key')
          return masterKey
        }
      }
    }
  })
})
