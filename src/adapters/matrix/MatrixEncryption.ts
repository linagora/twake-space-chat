import { MatrixError, type MatrixClient } from 'matrix-js-sdk'
import {
  CryptoEvent,
  type CryptoApi,
  decodeRecoveryKey,
  deriveRecoveryKeyFromPassphrase,
  DecryptionKeyDoesNotMatchError,
  type GeneratedSecretStorageKey
} from 'matrix-js-sdk/lib/crypto-api'
import { type UIAuthCallback } from 'matrix-js-sdk/lib/interactive-auth'

import { wait } from '@/adapters/http'
import {
  type DiscardSessionError,
  type Encryption,
  type RestoreHistoryError,
  type RemoveDeviceError,
  type SetUpRecoveryResult,
  type TrustDeviceError,
  type VerificationError,
  type VerifyDeviceError
} from '@/application/ports/Encryption'
import { type Device, type DeviceSecurity } from '@/domain/encryption'
import { ignoreExpected } from '@/domain/expected'
import { type Result } from '@/domain/result'

import { RecoveryKeyHolder } from './RecoveryKeyHolder'

export { RecoveryKeyHolder }

const TRACKING_ATTEMPTS = 40
const TRACKING_POLL_MS = 500
const STORAGE_ECHO_TRIES = 50
const STORAGE_ECHO_POLL_MS = 200
export class MatrixEncryption implements Encryption {
  readonly #client: MatrixClient
  readonly #recoveryKey: RecoveryKeyHolder
  readonly #reauthenticate: UIAuthCallback<void> | undefined

  constructor(
    client: MatrixClient,
    recoveryKey: RecoveryKeyHolder,
    reauthenticate?: UIAuthCallback<void>
  ) {
    this.#client = client
    this.#recoveryKey = recoveryKey
    this.#reauthenticate = reauthenticate
  }

  async fetchIdentityNeedsApproval(userId: string): Promise<boolean> {
    const status = await this.#client
      .getCrypto()
      ?.getUserVerificationStatus(userId)
      .catch(() => null)
    return status?.needsUserApproval ?? false
  }

  async saveIdentityApproval(
    userId: string
  ): Promise<Result<VerificationError>> {
    try {
      await this.#client.getCrypto()?.pinCurrentUserIdentity(userId)
      return { ok: true }
    } catch {
      return { ok: false, error: 'request_failed' }
    }
  }

  subscribeIdentityChange(userId: string, listener: () => void): () => void {
    const onIdentity = (changed: string): void => {
      if (changed === userId) listener()
    }
    const onDevices = (users: string[]): void => {
      if (users.includes(userId)) listener()
    }
    this.#client.on(CryptoEvent.UserTrustStatusChanged, onIdentity)
    this.#client.on(CryptoEvent.DevicesUpdated, onDevices)
    return () => {
      this.#client.off(CryptoEvent.UserTrustStatusChanged, onIdentity)
      this.#client.off(CryptoEvent.DevicesUpdated, onDevices)
    }
  }

  async fetchOwnDeviceKey(): Promise<string | null> {
    const keys = await this.#client.getCrypto()?.getOwnDeviceKeys()
    return keys?.ed25519 ?? null
  }

  async fetchDeviceSecurity(): Promise<DeviceSecurity> {
    const crypto = this.#client.getCrypto()
    const userId = this.#client.getUserId()
    const deviceId = this.#client.getDeviceId()
    if (!crypto || !userId || !deviceId) {
      return {
        isDeviceVerified: false,
        hasKeyBackup: false,
        hasSecretStorage: false
      }
    }
    const status = await crypto.getDeviceVerificationStatus(userId, deviceId)
    return {
      isDeviceVerified: status?.crossSigningVerified ?? false,
      hasKeyBackup: (await crypto.getKeyBackupInfo()) !== null,
      hasSecretStorage:
        (await this.#client.secretStorage.getDefaultKeyId()) !== null
    }
  }

  async saveDeviceVerification(
    recoveryKey: string,
    options?: { createMissingBackup: boolean }
  ): Promise<Result<VerifyDeviceError>> {
    const crypto = this.#client.getCrypto()
    const deviceId = this.#client.getDeviceId()
    if (!crypto || !deviceId) return { ok: false, error: 'request_failed' }

    const key = await this.#keyFromText(recoveryKey)
    if (key === null) return { ok: false, error: 'invalid_key' }

    this.#recoveryKey.hold(key)
    try {
      await this.#putBackSetAsideStorage(key)
      const opening = await this.#findOpenedStorageKey(key)
      if (opening.stored && opening.keyId === null) {
        return { ok: false, error: 'invalid_key' }
      }
      this.#recoveryKey.hold(key, opening.keyId)
      await crypto.checkKeyBackupAndEnable().catch(() => null)
      const userId = this.#client.getUserId()
      if (userId) await crypto.userHasCrossSigningKeys(userId, true)
      const opened = await this.#openBackupKey(crypto, {
        createMissingBackup: await this.#mayMakeBackup(opening.keyId, options)
      })
      if (!opened.ok) return opened
      await crypto.bootstrapCrossSigning({})
      await crypto.crossSignDevice(deviceId)
      if (userId) await crypto.getUserDeviceInfo([userId], true)
      await crypto.checkKeyBackupAndEnable()
      crypto.restoreKeyBackup().catch((error: unknown) => {
        console.warn('[encryption] Key backup restore failed', error)
      })
      return { ok: true }
    } catch {
      return { ok: false, error: 'request_failed' }
    } finally {
      this.#recoveryKey.forget()
    }
  }

  async fetchKeyOpensStorage(recoveryKey: string): Promise<boolean | null> {
    try {
      const key = await this.#keyFromText(recoveryKey)
      if (key === null) return false
      const opening = await this.#findOpenedStorageKey(key)
      return opening.stored ? opening.keyId !== null : null
    } catch (error) {
      ignoreExpected(
        error,
        'a key description of an unknown algorithm, or the server down: cannot tell'
      )
      return null
    }
  }

  async #mayMakeBackup(
    openedKeyId: string | null,
    options?: { createMissingBackup: boolean }
  ): Promise<boolean> {
    if (!options?.createMissingBackup) return false
    return (
      openedKeyId === null ||
      openedKeyId === (await this.#client.secretStorage.getDefaultKeyId())
    )
  }

  async #saveDefaultStorageKey(keyId: string | null): Promise<void> {
    const storage = this.#client.secretStorage
    await storage.setDefaultKeyId(keyId)
    for (let tries = 0; tries < STORAGE_ECHO_TRIES; tries++) {
      if ((await storage.getDefaultKeyId()) === keyId) return
      await new Promise(resolve => setTimeout(resolve, STORAGE_ECHO_POLL_MS))
    }
    throw new Error('secret_storage_key_not_synced')
  }

  async #putBackSetAsideStorage(key: Uint8Array): Promise<void> {
    const storage = this.#client.secretStorage
    if (await storage.getDefaultKeyId()) return
    const { keyId } = await this.#findOpenedStorageKey(key)
    if (keyId !== null) await this.#saveDefaultStorageKey(keyId)
  }

  async #keyFromText(text: string): Promise<Uint8Array | null> {
    try {
      return decodeRecoveryKey(text)
    } catch (error) {
      ignoreExpected(
        error,
        'not a recovery key, so a phrase, if the account has one'
      )
      // see above
    }
    try {
      const [, info] = (await this.#client.secretStorage.getKey()) ?? []
      const phrase = info?.passphrase
      if (phrase?.algorithm !== 'm.pbkdf2') return null
      return await deriveRecoveryKeyFromPassphrase(
        text,
        phrase.salt,
        phrase.iterations,
        phrase.bits ?? 256
      )
    } catch (error) {
      ignoreExpected(
        error,
        'a failed derivation or read is a key that does not open'
      )
      return null
    }
  }

  async #findOpenedStorageKey(
    key: Uint8Array
  ): Promise<{ stored: boolean; keyId: string | null }> {
    const storage = this.#client.secretStorage
    const keys = Object.entries(
      (await storage.isStored('m.cross_signing.master')) ?? {}
    )
    for (const [keyId, info] of keys) {
      if (await storage.checkKey(key, info)) return { stored: true, keyId }
    }
    if (keys.length > 0) return { stored: true, keyId: null }
    const defaultKey = await storage.getKey()
    if (!defaultKey) return { stored: false, keyId: null }
    const opens = await storage.checkKey(key, defaultKey[1])
    return { stored: true, keyId: opens ? defaultKey[0] : null }
  }

  async #openBackupKey(
    crypto: CryptoApi,
    options?: { createMissingBackup: boolean }
  ): Promise<Result<VerifyDeviceError>> {
    try {
      await crypto.loadSessionBackupPrivateKeyFromSecretStorage()
    } catch (error) {
      if (
        options?.createMissingBackup &&
        !(error instanceof DecryptionKeyDoesNotMatchError) &&
        (await this.#hasIdentitySecrets())
      ) {
        if ((await crypto.checkKeyBackupAndEnable())?.backupInfo) {
          return { ok: false, error: 'backup_not_ready' }
        }
        await crypto.bootstrapCrossSigning({})
        await crypto.resetKeyBackup()
        await crypto.loadSessionBackupPrivateKeyFromSecretStorage()
      } else {
        return {
          ok: false,
          error:
            error instanceof DecryptionKeyDoesNotMatchError
              ? 'invalid_key'
              : 'backup_not_ready'
        }
      }
    }
    return { ok: true }
  }

  async #hasIdentitySecrets(): Promise<boolean> {
    const names = [
      'm.cross_signing.master',
      'm.cross_signing.self_signing',
      'm.cross_signing.user_signing'
    ]
    try {
      const secrets = await Promise.all(
        names.map(name => this.#client.secretStorage.get(name))
      )
      return secrets.every(
        secret => typeof secret === 'string' && secret !== ''
      )
    } catch {
      return false
    }
  }

  async saveTrustedDevice(
    userId: string,
    deviceId: string,
    masterKey: string
  ): Promise<Result<TrustDeviceError>> {
    const crypto = this.#client.getCrypto()
    if (!crypto) return { ok: false, error: 'request_failed' }
    try {
      await crypto.getUserDeviceInfo([userId], true)
      for (let attempt = 0; ; attempt += 1) {
        const tracked = await crypto.getUserDeviceInfo([userId])
        const isTracked = tracked.get(userId)?.has(deviceId) === true
        const status = isTracked
          ? await crypto.getDeviceVerificationStatus(userId, deviceId)
          : null
        if (status?.signedByOwner) break
        if (attempt >= TRACKING_ATTEMPTS) {
          return {
            ok: false,
            error: isTracked ? 'device_unsigned' : 'request_failed'
          }
        }
        await wait(TRACKING_POLL_MS)
      }
      const held = await crypto.getUserCrossSigningKeys(userId)
      if (!Object.values(held?.master_key?.keys ?? {}).includes(masterKey)) {
        return { ok: false, error: 'identity_mismatch' }
      }
      const status = await crypto.getDeviceVerificationStatus(userId, deviceId)
      if (status?.isVerified()) return { ok: true }
      await crypto.setDeviceVerified(userId, deviceId, true)
      return { ok: true }
    } catch {
      return { ok: false, error: 'request_failed' }
    }
  }

  async fetchDeviceVerified(
    userId: string,
    deviceId: string
  ): Promise<boolean> {
    try {
      const status = await this.#client
        .getCrypto()
        ?.getDeviceVerificationStatus(userId, deviceId)
      return status?.isVerified() === true
    } catch (error) {
      ignoreExpected(
        error,
        'a crypto that fails vouches for nothing, so the device is not verified'
      )
      return false
    }
  }

  async saveSessionDiscard(
    roomId: string
  ): Promise<Result<DiscardSessionError>> {
    const crypto = this.#client.getCrypto()
    if (!crypto) return { ok: false, error: 'request_failed' }
    try {
      if (!(await crypto.isEncryptionEnabledInRoom(roomId))) {
        return { ok: false, error: 'not_encrypted' }
      }
      await crypto.forceDiscardSession(roomId)
      return { ok: true }
    } catch {
      return { ok: false, error: 'request_failed' }
    }
  }

  readonly #authenticate: UIAuthCallback<void> = makeRequest =>
    this.#reauthenticate
      ? this.#reauthenticate(makeRequest)
      : makeRequest(null).then(() => undefined)

  #proofOfIdentity(): {
    authenticate: UIAuthCallback<void>
    failure: () => 'reauthentication_failed' | 'request_failed'
  } {
    let asked = false
    return {
      authenticate: makeRequest =>
        this.#authenticate(async auth => {
          try {
            await makeRequest(auth)
          } catch (error) {
            if (
              error instanceof MatrixError &&
              error.httpStatus === 401 &&
              'flows' in error.data
            ) {
              asked = true
            }
            throw error
          }
        }),
      failure: () => (asked ? 'reauthentication_failed' : 'request_failed')
    }
  }

  async #hasPrivateIdentity(crypto: CryptoApi): Promise<boolean> {
    const keys = (await crypto.getCrossSigningStatus()).privateKeysCachedLocally
    return keys.masterKey && keys.selfSigningKey && keys.userSigningKey
  }

  async fetchDevices(): Promise<readonly Device[]> {
    const crypto = this.#client.getCrypto()
    const userId = this.#client.getUserId()
    const currentId = this.#client.getDeviceId()
    if (!userId) return []
    const { devices } = await this.#client.getDevices()
    const withKeys = (
      await crypto?.getUserDeviceInfo([userId], true).catch(() => null)
    )?.get(userId)
    const listed = await Promise.all(
      devices.map(async device => {
        const status = await crypto
          ?.getDeviceVerificationStatus(userId, device.device_id)
          .catch(() => null)
        return {
          id: device.device_id,
          name: device.display_name ?? null,
          lastSeenAt: device.last_seen_ts ?? null,
          isCurrent: device.device_id === currentId,
          isVerified: status?.crossSigningVerified ?? false,
          hasEncryption: withKeys?.has(device.device_id) ?? false,
          isBlocked: status?.blocked ?? false
        }
      })
    )
    return listed.sort(
      (a, b) =>
        Number(b.isCurrent) - Number(a.isCurrent) ||
        (b.lastSeenAt ?? 0) - (a.lastSeenAt ?? 0)
    )
  }

  async saveDeviceRemoval(
    deviceIds: readonly string[]
  ): Promise<Result<RemoveDeviceError>> {
    const proof = this.#proofOfIdentity()
    try {
      await proof.authenticate(async auth => {
        await this.#client.deleteMultipleDevices(
          [...deviceIds],
          auth ?? undefined
        )
      })
      return { ok: true }
    } catch {
      return { ok: false, error: proof.failure() }
    }
  }

  async saveDeviceName(
    deviceId: string,
    name: string
  ): Promise<Result<'request_failed'>> {
    try {
      await this.#client.setDeviceDetails(deviceId, { display_name: name })
      return { ok: true }
    } catch {
      return { ok: false, error: 'request_failed' }
    }
  }

  async saveDeviceBlock(
    deviceId: string,
    isBlocked: boolean
  ): Promise<Result<'request_failed'>> {
    const userId = this.#client.getUserId()
    const crypto = this.#client.getCrypto()
    if (!userId || !crypto) return { ok: false, error: 'request_failed' }
    try {
      await crypto.setDeviceBlocked(userId, deviceId, isBlocked)
      return { ok: true }
    } catch {
      return { ok: false, error: 'request_failed' }
    }
  }

  async saveIdentityReset(): Promise<SetUpRecoveryResult> {
    const crypto = this.#client.getCrypto()
    if (!crypto) return { ok: false, error: 'request_failed' }
    const storageKeyId = await this.#client.secretStorage.getDefaultKeyId()
    const userId = this.#client.getUserId()
    const deviceId = this.#client.getDeviceId()
    const proof = this.#proofOfIdentity()
    const kept: { secrets: object | null } = { secrets: null }
    const before =
      ((await crypto.exportSecretsBundle?.().catch(() => null)) as
        object | null | undefined) ?? null
    try {
      if (storageKeyId) await this.#saveDefaultStorageKey(null)
      await crypto.bootstrapCrossSigning({
        setupNewCrossSigning: true,
        authUploadDeviceSigningKeys: async makeRequest => {
          kept.secrets =
            ((await crypto.exportSecretsBundle?.()) as object | undefined) ??
            null
          await proof.authenticate(makeRequest)
        }
      })
      if (userId) await crypto.getUserDeviceInfo([userId], true)
      if (kept.secrets && !(await this.#hasPrivateIdentity(crypto))) {
        await crypto.importSecretsBundle?.(kept.secrets)
      }
    } catch {
      if (storageKeyId) {
        await this.#saveDefaultStorageKey(storageKeyId).catch(() => undefined)
      }
      if (before) await crypto.importSecretsBundle?.(before).catch(() => null)
      if (userId)
        await crypto.getUserDeviceInfo([userId], true).catch(() => null)
      return { ok: false, error: proof.failure() }
    }
    const created = await this.#createRecovery({ hasCrossSigning: true })
    if (created.ok && userId && deviceId) {
      await crypto.crossSignDevice(deviceId).catch(() => null)
      await crypto.getUserDeviceInfo([userId], true).catch(() => null)
    }
    return created
  }

  async createRecoveryKey(): Promise<string> {
    const crypto = this.#client.getCrypto()
    const generated = await crypto?.createRecoveryKeyFromPassphrase()
    if (!generated?.encodedPrivateKey)
      throw new Error('No crypto to make a key')
    return generated.encodedPrivateKey
  }

  async saveRecoverySetup(recoveryKey: string): Promise<SetUpRecoveryResult> {
    const crypto = this.#client.getCrypto()
    if (!crypto) return { ok: false, error: 'request_failed' }
    if (
      (await crypto.isSecretStorageReady()) ||
      (await crypto.getKeyBackupInfo()) !== null
    ) {
      return { ok: false, error: 'already_set_up' }
    }
    const hasCrossSigning =
      (await crypto.getCrossSigningStatus()).publicKeysOnDevice &&
      (await crypto.isCrossSigningReady())
    return this.#createRecovery({ hasCrossSigning, recoveryKey })
  }

  async #createRecovery(options: {
    hasCrossSigning: boolean
    recoveryKey?: string
  }): Promise<SetUpRecoveryResult> {
    const crypto = this.#client.getCrypto()
    if (!crypto) return { ok: false, error: 'request_failed' }
    if (!options.hasCrossSigning) {
      const proof = this.#proofOfIdentity()
      try {
        await crypto.bootstrapCrossSigning({
          setupNewCrossSigning: true,
          authUploadDeviceSigningKeys: proof.authenticate
        })
      } catch {
        return { ok: false, error: proof.failure() }
      }
    }
    try {
      const generated: GeneratedSecretStorageKey = options.recoveryKey
        ? {
            privateKey: decodeRecoveryKey(options.recoveryKey),
            encodedPrivateKey: options.recoveryKey
          }
        : await crypto.createRecoveryKeyFromPassphrase()
      const recoveryKey = generated.encodedPrivateKey
      if (!recoveryKey) return { ok: false, error: 'request_failed' }
      this.#recoveryKey.hold(decodeRecoveryKey(recoveryKey))
      try {
        await crypto.bootstrapSecretStorage({
          createSecretStorageKey: () => Promise.resolve(generated),
          setupNewSecretStorage: true,
          setupNewKeyBackup: true
        })
      } catch (error) {
        if (!(await this.#opensDefaultStorage(generated.privateKey))) {
          throw error
        }
      } finally {
        this.#recoveryKey.forget()
      }
      return { ok: true, recoveryKey }
    } catch {
      return { ok: false, error: 'request_failed' }
    }
  }

  async #opensDefaultStorage(key: Uint8Array): Promise<boolean> {
    const storage = this.#client.secretStorage
    for (let tries = 0; tries < STORAGE_ECHO_TRIES; tries++) {
      const storageKey = await storage.getKey().catch(() => null)
      if (storageKey && (await storage.checkKey(key, storageKey[1]))) {
        return true
      }
      await new Promise(resolve => setTimeout(resolve, STORAGE_ECHO_POLL_MS))
    }
    return false
  }

  async saveHistoryRestore(): Promise<Result<RestoreHistoryError>> {
    const crypto = this.#client.getCrypto()
    if (!crypto) return { ok: false, error: 'request_failed' }
    try {
      if ((await crypto.getKeyBackupInfo()) === null) {
        return { ok: false, error: 'no_key_backup' }
      }
      await crypto.restoreKeyBackup()
      return { ok: true }
    } catch {
      return { ok: false, error: 'request_failed' }
    }
  }
}
