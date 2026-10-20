import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRecoveryVault } from '@/test/fakes/InMemoryRecoveryVault'

import {
  makeBlockDevice,
  makeRemoveDevice,
  makeRenameDevice,
  makeResetIdentity
} from './devices'

describe('devices', () => {
  it('signs another device out', async () => {
    const encryption = new InMemoryEncryption({ validKey: 'k' })
    encryption.devices = [
      {
        id: 'ME',
        name: null,
        lastSeenAt: 2,
        isCurrent: true,
        isVerified: true,
        hasEncryption: true,
        isBlocked: false
      },
      {
        id: 'OLD',
        name: 'Phone',
        lastSeenAt: 1,
        isCurrent: false,
        isVerified: false,
        hasEncryption: true,
        isBlocked: false
      }
    ]

    await makeRemoveDevice({ encryption, analytics: new InMemoryAnalytics() })(
      ['OLD'],
      'pointer'
    )

    expect(encryption.removedDevices).toEqual(['OLD'])
    expect((await encryption.fetchDevices()).map(device => device.id)).toEqual([
      'ME'
    ])
  })
})

describe('blockDevice', () => {
  it('blocks then unblocks a device, and tracks both', async () => {
    const encryption = new InMemoryEncryption({ validKey: 'k' })
    const analytics = new InMemoryAnalytics()
    encryption.devices = [
      {
        id: 'OLD',
        name: null,
        lastSeenAt: 1,
        isCurrent: false,
        isVerified: false,
        hasEncryption: true,
        isBlocked: false
      }
    ]
    const block = makeBlockDevice({ encryption, analytics })

    await block('OLD', true, 'pointer')
    expect((await encryption.fetchDevices())[0]?.isBlocked).toBe(true)
    await block('OLD', false, 'pointer')
    expect((await encryption.fetchDevices())[0]?.isBlocked).toBe(false)

    expect(analytics.events).toEqual([
      { name: 'device_block_changed', isBlocked: true, input: 'pointer' },
      { name: 'device_block_changed', isBlocked: false, input: 'pointer' }
    ])
  })
})

describe('resetIdentity', () => {
  it('keeps the new key in the vault, as the first one (D14)', async () => {
    const encryption = new InMemoryEncryption({ validKey: 'k' })
    const recoveryVault = new InMemoryRecoveryVault()
    const analytics = new InMemoryAnalytics()

    const result = await makeResetIdentity({
      encryption,
      analytics,
      recoveryVault
    })('pointer')

    expect(result).toEqual({ ok: true, keySaved: true })
    expect(await recoveryVault.fetchRecoveryKey()).toBe('new-key-1')
    expect(analytics.events.at(-1)).toEqual({
      name: 'identity_reset_succeeded',
      keySaved: true
    })
  })

  it('replaces the key of the old identity in the vault, which opens nothing now', async () => {
    const recoveryVault = new InMemoryRecoveryVault({ recoveryKey: 'old-key' })

    const result = await makeResetIdentity({
      encryption: new InMemoryEncryption({ validKey: 'old-key' }),
      analytics: new InMemoryAnalytics(),
      recoveryVault
    })('pointer')

    expect(result).toEqual({ ok: true, keySaved: true })
    expect(await recoveryVault.fetchRecoveryKey()).toBe('new-key-1')
  })

  it('gives the key to the user when there is no vault', async () => {
    const result = await makeResetIdentity({
      encryption: new InMemoryEncryption({ validKey: 'k' }),
      analytics: new InMemoryAnalytics()
    })('pointer')

    expect(result).toEqual({
      ok: true,
      keySaved: false,
      recoveryKey: 'new-key-1'
    })
  })
})

describe('renameDevice', () => {
  it('names a device, without the spaces around', async () => {
    const encryption = new InMemoryEncryption({ validKey: 'k' })
    encryption.devices = [
      {
        id: 'ME',
        name: null,
        lastSeenAt: 2,
        isCurrent: true,
        isVerified: true,
        hasEncryption: true,
        isBlocked: false
      }
    ]

    await makeRenameDevice({ encryption, analytics: new InMemoryAnalytics() })(
      'ME',
      '  Laptop ',
      'keyboard'
    )

    expect((await encryption.fetchDevices())[0]?.name).toBe('Laptop')
  })
})
