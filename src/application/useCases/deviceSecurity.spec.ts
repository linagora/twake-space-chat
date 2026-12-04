import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'

import {
  makeFetchDeviceSecurity,
  makeRestoreHistory,
  makeVerifyDevice
} from './deviceSecurity'

// A real recovery key, as the secret storage shows it, in groups
const GROUPED_KEY =
  'EsT3 4kza y1Xs efFA tKyi HVwT kdEP 4UEk rvNr dFvy 8nGq AkqP'
const KEY = GROUPED_KEY.replace(/ /g, '')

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

    const result = await verifyDevice(
      ` ${GROUPED_KEY.replace(/ /, '\n')} `,
      'keyboard'
    )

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

  it('lets a typed key make the missing backup', async () => {
    const encryption = new InMemoryEncryption({
      validKey: KEY,
      security: {
        isDeviceVerified: false,
        hasKeyBackup: false,
        hasSecretStorage: true
      }
    })
    const analytics = new InMemoryAnalytics()

    await makeVerifyDevice({ encryption, analytics })(KEY, 'keyboard')

    expect(encryption.createdBackups).toBe(1)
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

// Need of 2026-12-04 (a tester of chat-ng): users coming from Element have a
// Security Phrase, not a recovery key. A phrase has spaces that mean
// something: only a recovery key (written in groups) has them removed.
describe('verifyDevice, a security phrase', () => {
  const PHRASE = 'correct horse battery staple'
  const REAL_KEY = GROUPED_KEY

  it('hands a phrase to the encryption intact, trimmed only', async () => {
    const { encryption, analytics } = setup()
    const verifyDevice = makeVerifyDevice({ encryption, analytics })

    await verifyDevice(`  ${PHRASE}\n`, 'keyboard')

    expect(encryption.submittedKeys).toEqual([PHRASE])
  })

  it('still removes the spaces of a recovery key written in groups', async () => {
    const { encryption, analytics } = setup()
    const verifyDevice = makeVerifyDevice({ encryption, analytics })

    await verifyDevice(` ${REAL_KEY}\n`, 'keyboard')

    expect(encryption.submittedKeys).toEqual([REAL_KEY.replace(/ /g, '')])
  })

  it('refuses a blank text without asking the encryption', async () => {
    const { encryption, analytics } = setup()
    const verifyDevice = makeVerifyDevice({ encryption, analytics })

    expect(await verifyDevice(' \n ', 'keyboard')).toEqual({
      ok: false,
      error: 'empty_key'
    })
    expect(encryption.submittedKeys).toEqual([])
  })
})
