import { describeEncryptionContract } from '@/application/ports/contracts/Encryption.contract'

import { InMemoryEncryption } from './InMemoryEncryption'

describe('InMemoryEncryption', () => {
  describeEncryptionContract(() => {
    // A new account: no recovery key, no backup
    const fake = new InMemoryEncryption({
      validKey: 'key',
      security: {
        isDeviceVerified: false,
        hasKeyBackup: false,
        hasSecretStorage: false
      }
    })
    fake.devices = [
      {
        id: 'DEVICE',
        name: null,
        lastSeenAt: null,
        isCurrent: true,
        isVerified: false,
        hasEncryption: true,
        isBlocked: false
      }
    ]
    fake.encryptedRooms.add('!encrypted:test')
    return Promise.resolve({
      port: fake,
      currentDeviceId: 'DEVICE',
      plainRoomId: '!plain:test',
      encryptedRoomId: '!encrypted:test',
      otherMember: {
        userId: '@other:test',
        deviceId: 'OTHERDEVICE',
        publishIdentity: () => {
          fake.masterKeys.set('@other:test', 'b3RoZXIgbWFzdGVy')
          return Promise.resolve('b3RoZXIgbWFzdGVy')
        }
      },
      // The fake answers at once: nothing to wait for
      settle: async read => {
        const value = await read()
        if (!value) throw new Error('Not settled')
        return value
      }
    })
  })
})
