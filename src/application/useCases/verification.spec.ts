import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { InMemoryEncryption } from '@/adapters/memory/InMemoryEncryption'

import { makeVerification } from './verification'

describe('verification', () => {
  it('verifies the device once the user says the emojis are the same', async () => {
    const encryption = new InMemoryEncryption({ validKey: 'k' })
    const analytics = new InMemoryAnalytics()
    const verification = makeVerification({ encryption, analytics })

    await verification.request(null, 'pointer')
    encryption.verification = {
      phase: 'comparing',
      emojis: [{ symbol: '🐶', name: 'Dog' }]
    }
    await verification.compare(true, 'pointer')

    expect(encryption.verificationRequests).toEqual([null])
    expect(await verification.fetch()).toEqual({ phase: 'done', emojis: [] })
    expect((await encryption.fetchDeviceSecurity()).isDeviceVerified).toBe(true)
    expect(analytics.events.map(event => event.name)).toEqual([
      'verification_requested',
      'verification_compared'
    ])
  })

  it('trusts nothing when the emojis differ', async () => {
    const encryption = new InMemoryEncryption({ validKey: 'k' })
    encryption.verification = { phase: 'comparing', emojis: [] }
    const verification = makeVerification({
      encryption,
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
      encryption: new InMemoryEncryption({ validKey: 'k' }),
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
