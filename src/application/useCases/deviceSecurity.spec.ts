import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'

import {
  makeFetchDeviceSecurity,
  makeRestoreHistory,
  makeVerifyDevice
} from './deviceSecurity'

const KEY = 'EsTc3jGqbn9a'

const setup = (): {
  encryption: InMemoryEncryption
  analytics: InMemoryAnalytics
} => ({
  encryption: new InMemoryEncryption({ validKey: KEY }),
  analytics: new InMemoryAnalytics()
})

describe('verifyDevice', () => {
  it('verifies the device with the pasted key, spaces removed', async () => {
    const { encryption, analytics } = setup()
    const verifyDevice = makeVerifyDevice({ encryption, analytics })

    const result = await verifyDevice(' EsTc 3jGq\nbn9a ', 'keyboard')

    expect(result).toEqual({ ok: true })
    expect(encryption.submittedKeys).toEqual([KEY])
    expect(await makeFetchDeviceSecurity({ encryption })()).toMatchObject({
      isDeviceVerified: true
    })
    expect(analytics.events.map(event => event.name)).toEqual([
      'device_verification_submitted',
      'device_verification_succeeded'
    ])
  })

  it('makes the missing backup of an account that has none', async () => {
    const analytics = new InMemoryAnalytics()
    const withBackup = new InMemoryEncryption({ validKey: KEY })
    const withoutBackup = new InMemoryEncryption({
      validKey: KEY,
      security: {
        isDeviceVerified: false,
        hasKeyBackup: false,
        hasSecretStorage: true
      }
    })

    await makeVerifyDevice({ encryption: withBackup, analytics })(
      KEY,
      'keyboard'
    )
    await makeVerifyDevice({ encryption: withoutBackup, analytics })(
      KEY,
      'keyboard'
    )

    expect(withBackup.createdBackups).toBe(0)
    expect(withoutBackup.createdBackups).toBe(1)
  })

  it('reports a wrong key and never a success', async () => {
    const { encryption, analytics } = setup()
    const verifyDevice = makeVerifyDevice({ encryption, analytics })

    const result = await verifyDevice('wrong', 'pointer')

    expect(result).toEqual({ ok: false, error: 'invalid_key' })
    expect(await makeFetchDeviceSecurity({ encryption })()).toMatchObject({
      isDeviceVerified: false
    })
    expect(analytics.events.at(-1)).toEqual({
      name: 'device_verification_failed',
      method: 'recovery_key',
      errorCode: 'invalid_key'
    })
  })

  it('refuses an empty field without asking the encryption', async () => {
    const { encryption, analytics } = setup()
    const verifyDevice = makeVerifyDevice({ encryption, analytics })

    const result = await verifyDevice('  ', 'pointer')

    expect(result).toEqual({ ok: false, error: 'empty_key' })
    expect(encryption.submittedKeys).toEqual([])
  })
})

describe('restoreHistory', () => {
  it('asks the key backup again and tracks it', async () => {
    const { encryption, analytics } = setup()

    const result = await makeRestoreHistory({ encryption, analytics })(
      'pointer'
    )

    expect(result).toEqual({ ok: true })
    expect(encryption.restoreCount).toBe(1)
    expect(analytics.events.map(event => event.name)).toEqual([
      'history_restore_requested',
      'history_restore_succeeded'
    ])
  })

  it('reports the missing backup', async () => {
    const analytics = new InMemoryAnalytics()
    const encryption = new InMemoryEncryption({
      validKey: KEY,
      restoreError: 'no_key_backup'
    })

    const result = await makeRestoreHistory({ encryption, analytics })(
      'pointer'
    )

    expect(result).toEqual({ ok: false, error: 'no_key_backup' })
    expect(analytics.events.at(-1)).toEqual({
      name: 'history_restore_failed',
      errorCode: 'no_key_backup'
    })
  })
})
