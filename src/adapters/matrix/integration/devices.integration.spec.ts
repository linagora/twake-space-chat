// Runs against the stack of e2e/docker: `e2e/scripts/start.sh` first.
import { Method } from 'matrix-js-sdk'
import { decodeRecoveryKey } from 'matrix-js-sdk/lib/crypto-api'

import { startUser, waitFor, type ChatUser } from './chatUsers'

const RUN = String(Date.now())

describe('devices and identity reset on a real Synapse', () => {
  let first: ChatUser
  let second: ChatUser

  beforeAll(async () => {
    first = await startUser(`devices${RUN}`)
    const setUp = await first.app.encryption.setUpRecovery('pointer')
    if (!setUp.ok) throw new Error(setUp.error)
    second = await startUser(`devices${RUN}`, { isNewDevice: true })
  }, 120_000)

  afterAll(() => {
    first.chat.stop()
    second.chat.stop()
  })

  it('lists the devices, this one first and verified, then signs the other out', async () => {
    const devices = await first.app.encryption.fetchDevices()
    const secondId = second.chat.client.getDeviceId() ?? ''

    expect(devices[0]).toMatchObject({ isCurrent: true, isVerified: true })
    expect(devices.find(device => device.id === secondId)).toMatchObject({
      isCurrent: false,
      isVerified: false
    })

    const removed = await first.app.encryption.removeDevice(
      [secondId],
      'pointer'
    )

    expect(removed).toEqual({ ok: true })
    expect(
      (await first.app.encryption.fetchDevices()).map(device => device.id)
    ).not.toContain(secondId)
  })

  it('resets the identity: a new recovery key, and this device still verified', async () => {
    const result = await first.app.encryption.resetIdentity('pointer')

    expect(result).toMatchObject({ ok: true, keySaved: false })
    expect(result.ok && !result.keySaved ? result.recoveryKey : '').toMatch(
      /^Es/
    )
    expect(
      (await first.app.encryption.fetchDeviceSecurity()).isDeviceVerified
    ).toBe(true)
  })

  it('keeps the backup and the secret storage when the server is refused the proof', async () => {
    const refusing = await startUser(`devices${RUN}`, {
      isNewDevice: true,
      refusesReauthentication: true
    })
    const crypto = first.chat.client.getCrypto()
    const backup = await crypto?.getKeyBackupInfo()

    const result = await refusing.app.encryption.resetIdentity('pointer')
    refusing.chat.stop()

    expect(result).toEqual({ ok: false, error: 'reauthentication_failed' })
    expect((await crypto?.getKeyBackupInfo())?.version).toBe(backup?.version)
    // The secret storage set aside, then put back, reaches it by the sync
    expect(await waitFor(async () => crypto?.isSecretStorageReady())).toBe(true)
  })

  it('resets from a device that cannot unlock the account', async () => {
    const stranded = await startUser(`devices${RUN}`, { isNewDevice: true })

    const result = await stranded.app.encryption.resetIdentity('pointer')
    const security = await stranded.app.encryption.fetchDeviceSecurity()
    stranded.chat.stop()

    expect(result).toMatchObject({ ok: true })
    expect(security).toEqual({
      isDeviceVerified: true,
      hasKeyBackup: true,
      hasSecretStorage: true
    })
  })

  it('a key puts back the secret storage a reset left aside (tab closed)', async () => {
    const reset = await first.app.encryption.resetIdentity('pointer')
    const recoveryKey = reset.ok && !reset.keySaved ? reset.recoveryKey : ''
    await first.chat.client.secretStorage.setDefaultKeyId(null)
    const later = await startUser(`devices${RUN}`, { isNewDevice: true })

    const result = await later.app.encryption.verifyDevice(
      recoveryKey,
      'keyboard'
    )
    later.chat.stop()

    expect(result).toEqual({ ok: true })
    expect(
      await waitFor(async () =>
        first.chat.client.getCrypto()?.isSecretStorageReady()
      )
    ).toBe(true)
  })

  it('hands back the key of the secret storage when the backup fails after it', async () => {
    const cut = await startUser(`devices${RUN}`, { isNewDevice: true })
    // The server refuses the new backup, once: the key is the default of
    // the secret storage by then
    const http = cut.chat.client.http
    const request = http.authedRequest.bind(http)
    let refused = false
    http.authedRequest = ((method, path, ...rest) => {
      if (!refused && method === Method.Post && path === '/room_keys/version') {
        refused = true
        return Promise.reject(new Error('backup refused'))
      }
      return request(method, path, ...rest)
    }) as typeof http.authedRequest

    const result = await cut.app.encryption.resetIdentity('pointer')
    const recoveryKey = result.ok && !result.keySaved ? result.recoveryKey : ''
    const storage = cut.chat.client.secretStorage
    const storageKey = await storage.getKey()
    const opens =
      recoveryKey !== '' &&
      storageKey !== null &&
      (await storage.checkKey(decodeRecoveryKey(recoveryKey), storageKey[1]))
    cut.chat.stop()

    expect(refused).toBe(true)
    expect(result).toMatchObject({ ok: true })
    expect(opens).toBe(true)
  })
})
