import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'

import { makeVerification } from './verification'

describe('verification', () => {
  it('verifies the device once the user says the emojis are the same', async () => {
    const encryption = new InMemoryEncryption({ validKey: 'k' })
    const analytics = new InMemoryAnalytics()
    const verification = makeVerification({
      verification: encryption,
      analytics
    })

    await verification.request(null, 'pointer')
    encryption.verification = {
      phase: 'comparing',
      emojis: [{ symbol: '🐶', name: 'Dog' }],
      qrCode: null
    }
    await verification.compare(true, 'pointer')

    expect(encryption.verificationRequests).toEqual([null])
    expect(await verification.fetch()).toEqual({
      phase: 'done',
      emojis: [],
      qrCode: null
    })
    expect((await encryption.fetchDeviceSecurity()).isDeviceVerified).toBe(true)
    expect(analytics.events.map(event => event.name)).toEqual([
      'verification_requested',
      'verification_compared'
    ])
  })

  it('verifies the device once the user confirms that the other one scanned the code', async () => {
    const encryption = new InMemoryEncryption({ validKey: 'k' })
    const analytics = new InMemoryAnalytics()
    const verification = makeVerification({
      verification: encryption,
      analytics
    })
    encryption.verification = {
      phase: 'qr_scanned',
      emojis: [],
      qrCode: null
    }

    await verification.confirmScan(true, 'pointer')

    expect((await verification.fetch())?.phase).toBe('done')
    expect((await encryption.fetchDeviceSecurity()).isDeviceVerified).toBe(true)
    expect(analytics.events).toEqual([
      { name: 'verification_scan_confirmed', input: 'pointer', isOk: true }
    ])
  })

  it('hands the code this device scanned to the encryption, then the other device confirms', async () => {
    const encryption = new InMemoryEncryption({ validKey: 'k' })
    const analytics = new InMemoryAnalytics()
    const verification = makeVerification({
      verification: encryption,
      analytics
    })
    encryption.verification = { phase: 'choosing', emojis: [], qrCode: null }

    const result = await verification.scan(new Uint8Array([7, 8, 9]), 'pointer')

    expect(result).toEqual({ ok: true })
    expect(encryption.scannedCodes).toEqual([new Uint8Array([7, 8, 9])])
    expect((await verification.fetch())?.phase).toBe('scanned')
    expect(analytics.events).toEqual([
      { name: 'verification_qr_scanned', input: 'pointer' }
    ])
  })

  it('lets the user prefer the emojis to the code', async () => {
    const encryption = new InMemoryEncryption({ validKey: 'k' })
    const analytics = new InMemoryAnalytics()
    const verification = makeVerification({
      verification: encryption,
      analytics
    })
    encryption.verification = {
      phase: 'showing_qr',
      emojis: [],
      qrCode: new Uint8Array([1, 2, 3])
    }

    await verification.useEmojis('pointer')

    expect((await verification.fetch())?.phase).toBe('waiting')
    expect(analytics.events.map(event => event.name)).toEqual([
      'verification_emojis_chosen'
    ])
  })

  it('trusts nothing when the emojis differ', async () => {
    const encryption = new InMemoryEncryption({ validKey: 'k' })
    encryption.verification = { phase: 'comparing', emojis: [], qrCode: null }
    const verification = makeVerification({
      verification: encryption,
      analytics: new InMemoryAnalytics()
    })

    await verification.compare(false, 'pointer')

    expect((await verification.fetch())?.phase).toBe('cancelled')
    expect((await encryption.fetchDeviceSecurity()).isDeviceVerified).toBe(
      false
    )
  })

  it('reports an action without a verification in progress', async () => {
    const analytics = new InMemoryAnalytics()
    const verification = makeVerification({
      verification: new InMemoryEncryption({ validKey: 'k' }),
      analytics
    })

    const result = await verification.accept('keyboard')

    expect(result).toEqual({ ok: false, error: 'no_verification' })
    expect(analytics.events.at(-1)).toEqual({
      name: 'verification_failed',
      errorCode: 'no_verification'
    })
  })
})
