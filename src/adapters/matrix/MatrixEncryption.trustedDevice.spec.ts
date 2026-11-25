import { type MatrixClient } from 'matrix-js-sdk'
import { DeviceVerificationStatus } from 'matrix-js-sdk/lib/crypto-api'

import { MatrixEncryption, RecoveryKeyHolder } from './MatrixEncryption'

// Issue #1448. Two needs of the device of the assistant (D212):
// - the master key the harness attests and the signature of the device are
//   checked on one answer of the server: the identity the crypto holds, the
//   one its `signedByOwner` is computed from. A second `/keys/query` of its
//   own lets a server answer the master key check and the device check
//   differently;
// - whether a device is verified is what the crypto says of it
//   (`fetchDeviceVerified`), never who the user is: the « Verified by Twake »
//   badge reads it.

const BOT = '@bot_a:localhost'
const DEVICE = 'BOTDEVICE'
const ATTESTED = 'YXR0ZXN0ZWQgbWFzdGVy'
const FORGED = 'Zm9yZ2VkIG1hc3Rlcg'

const masterKeyInfo = (
  key: string
): { master_key: { user_id: string; usage: string[]; keys: object } } => ({
  master_key: {
    user_id: BOT,
    usage: ['master'],
    keys: { [`ed25519:${key}`]: key }
  }
})

interface Setup {
  /** The master key the crypto holds for the bot, read on each call. */
  heldMasterKey: () => string | null
  /** What the server answers to a `/keys/query` sent by the adapter itself. */
  queriedMasterKey?: string
  /** The device is tracked from that call of `getUserDeviceInfo` on. */
  trackedFrom?: number
  /** Called the first time the device is found tracked. */
  onTracked?: () => void
  signedByOwner?: boolean
  localVerified?: boolean
}

interface Subject {
  encryption: MatrixEncryption
  /** The requests the adapter sent through the client itself. */
  requests: string[]
  setDeviceVerified: jest.Mock
}

function setup(options: Setup): Subject {
  let lookups = 0
  let localVerified = options.localVerified ?? false
  const setDeviceVerified = jest.fn(() => {
    localVerified = true
    return Promise.resolve()
  })
  const crypto = {
    getUserDeviceInfo: () => {
      lookups += 1
      const isTracked = lookups > (options.trackedFrom ?? 0)
      if (isTracked) options.onTracked?.()
      return Promise.resolve(
        new Map(isTracked ? [[BOT, new Map([[DEVICE, {}]])]] : [])
      )
    },
    getUserCrossSigningKeys: () => {
      const key = options.heldMasterKey()
      return Promise.resolve(key === null ? null : masterKeyInfo(key))
    },
    getDeviceVerificationStatus: () =>
      Promise.resolve(
        new DeviceVerificationStatus({
          signedByOwner: options.signedByOwner ?? true,
          crossSigningVerified: false,
          localVerified
        })
      ),
    setDeviceVerified
  }
  const requests: string[] = []
  // eslint-disable-next-line no-restricted-syntax -- a client of the few calls the trust makes
  const client = {
    getCrypto: () => crypto,
    getUserId: () => '@a:localhost',
    getDeviceId: () => 'DEVICE',
    http: {
      authedRequest: (_method: string, path: string) => {
        requests.push(path)
        return Promise.resolve({
          master_keys: {
            [BOT]: masterKeyInfo(options.queriedMasterKey ?? ATTESTED)
              .master_key
          }
        })
      }
    }
  } as unknown as MatrixClient
  return {
    encryption: new MatrixEncryption(client, new RecoveryKeyHolder()),
    requests,
    setDeviceVerified
  }
}

describe('MatrixEncryption.saveTrustedDevice, one answer of the server', () => {
  it('refuses the device when the identity the crypto holds is not the one attested, whatever another query says', async () => {
    const { encryption, setDeviceVerified } = setup({
      heldMasterKey: () => FORGED,
      // A server that tells the adapter what the harness attests, and the
      // crypto another identity, the one that signed the device
      queriedMasterKey: ATTESTED
    })

    expect(await encryption.saveTrustedDevice(BOT, DEVICE, ATTESTED)).toEqual({
      ok: false,
      error: 'identity_mismatch'
    })
    expect(setDeviceVerified).not.toHaveBeenCalled()
  })

  it('trusts the device signed by the identity attested, without a key query of its own', async () => {
    const { encryption, requests, setDeviceVerified } = setup({
      heldMasterKey: () => ATTESTED
    })

    expect(await encryption.saveTrustedDevice(BOT, DEVICE, ATTESTED)).toEqual({
      ok: true
    })
    expect(setDeviceVerified).toHaveBeenCalledWith(BOT, DEVICE, true)
    expect(requests.filter(path => path.includes('/keys/query'))).toEqual([])
  })

  it('reads the identity the crypto learnt once it tracks the device', async () => {
    let isTracked = false
    const { encryption } = setup({
      // The crypto knows the user once the sync makes it track them
      heldMasterKey: () => (isTracked ? ATTESTED : null),
      trackedFrom: 2,
      onTracked: () => {
        isTracked = true
      }
    })
    jest.useFakeTimers()
    try {
      const result = encryption.saveTrustedDevice(BOT, DEVICE, ATTESTED)
      await jest.runAllTimersAsync()

      expect(await result).toEqual({ ok: true })
    } finally {
      jest.useRealTimers()
    }
  })

  it('refuses a device its owner did not sign, under the identity attested', async () => {
    const { encryption, setDeviceVerified } = setup({
      heldMasterKey: () => ATTESTED,
      signedByOwner: false
    })
    jest.useFakeTimers()
    try {
      const result = encryption.saveTrustedDevice(BOT, DEVICE, ATTESTED)
      await jest.runAllTimersAsync()

      expect(await result).toEqual({ ok: false, error: 'device_unsigned' })
    } finally {
      jest.useRealTimers()
    }
    expect(setDeviceVerified).not.toHaveBeenCalled()
  })
})

describe('MatrixEncryption.fetchDeviceVerified', () => {
  it('says verified a device the crypto verified', async () => {
    const { encryption } = setup({
      heldMasterKey: () => ATTESTED,
      localVerified: true
    })

    expect(await encryption.fetchDeviceVerified(BOT, DEVICE)).toBe(true)
  })

  it('says a device signed by its owner but never verified here is not verified', async () => {
    const { encryption } = setup({ heldMasterKey: () => ATTESTED })

    expect(await encryption.fetchDeviceVerified(BOT, DEVICE)).toBe(false)
  })

  it('says not verified when the crypto knows no such device, or fails', async () => {
    // eslint-disable-next-line no-restricted-syntax -- a client of the one call the read makes
    const unknown = {
      getCrypto: () => ({
        getDeviceVerificationStatus: () => Promise.resolve(null)
      })
    } as unknown as MatrixClient
    // eslint-disable-next-line no-restricted-syntax -- a client of the one call the read makes
    const failing = {
      getCrypto: () => ({
        getDeviceVerificationStatus: () => Promise.reject(new Error('store'))
      })
    } as unknown as MatrixClient
    // eslint-disable-next-line no-restricted-syntax -- a client without crypto
    const without = { getCrypto: () => undefined } as unknown as MatrixClient

    for (const client of [unknown, failing, without]) {
      const encryption = new MatrixEncryption(client, new RecoveryKeyHolder())
      expect(await encryption.fetchDeviceVerified(BOT, DEVICE)).toBe(false)
    }
  })
})
