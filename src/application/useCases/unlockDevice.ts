import { type Encryption } from '@/application/ports/Encryption'
import { type RecoveryVault } from '@/application/ports/RecoveryVault'

/**
 * - `already_verified`: nothing to do.
 * - `verified_from_vault`: the key kept by the vault verified the device.
 * - `set_up`: the account had no encryption; it was created and its key kept.
 * - `set_up_not_saved`: created, but the vault refused the key: the user must
 *   be shown the key, or it is lost with this device.
 * - `needs_key`: the account is set up and the vault has no (valid) key: the
 *   user enters it.
 */
export type UnlockDeviceOutcome =
  | { status: 'already_verified' }
  | { status: 'verified_from_vault' }
  // also the device that lost a start race and took the key of the other
  | { status: 'set_up' }
  | { status: 'set_up_not_saved'; recoveryKey: string }
  | { status: 'needs_key' }

export type UnlockDevice = () => Promise<UnlockDeviceOutcome>

/** How long a device waits for the key another device is about to keep. */
const VAULT_WAIT_MS = 20_000
const VAULT_POLL_MS = 1000

/**
 * Makes a device able to read the encrypted history without asking the user
 * anything, the way Twake Chat does: the recovery key lives in the vault.
 * Runs once after sign-in; it is not a user action, so it tracks nothing.
 */
export function makeUnlockDevice(deps: {
  encryption: Pick<
    Encryption,
    | 'createRecoveryKey'
    | 'fetchDeviceSecurity'
    | 'saveDeviceVerification'
    | 'saveRecoverySetup'
  >
  recoveryVault: RecoveryVault
  /** Injected by the tests; the clock otherwise. */
  wait?: (ms: number) => Promise<void>
  /** Each step taken, for the tests of a race between devices. */
  onStep?: (step: string, detail: string) => void
}): UnlockDevice {
  const { encryption, recoveryVault } = deps
  const step = deps.onStep ?? ((): void => undefined)
  const wait =
    deps.wait ?? (ms => new Promise(resolve => setTimeout(resolve, ms)))

  /**
   * Tries again, once a poll, until `attempt` answers (not null) or the wait
   * is over; null then. `waited`: the milliseconds spent so far.
   */
  const poll = async <T>(
    attempt: (waited: number) => Promise<T | null>
  ): Promise<T | null> => {
    for (let waited = 0; ; waited += VAULT_POLL_MS) {
      const value = await attempt(waited)
      if (value !== null || waited >= VAULT_WAIT_MS) return value
      await wait(VAULT_POLL_MS)
    }
  }

  /**
   * Verifies with the key of the vault. Anything but a wrong key may mean
   * that the device that kept it is still finishing: try again for a while.
   * Past that, the other device died before its backup key was kept (a tab
   * closed): this one makes the backup, since the key opens the storage.
   */
  const verifyWith = async (key: string): Promise<UnlockDeviceOutcome> =>
    (await poll<UnlockDeviceOutcome>(async waited => {
      const verified = await encryption.saveDeviceVerification(key, {
        createMissingBackup: waited >= VAULT_WAIT_MS
      })
      step('verify', verified.ok ? 'ok' : verified.error)
      if (verified.ok) return { status: 'verified_from_vault' }
      return verified.error === 'invalid_key' ? { status: 'needs_key' } : null
    })) ?? { status: 'needs_key' }

  /** The key of the vault; `undefined` when the vault cannot answer. */
  const readVault = (): Promise<string | null | undefined> =>
    recoveryVault.fetchRecoveryKey().catch(() => undefined)

  return async () => {
    const security = await encryption.fetchDeviceSecurity()
    if (security.isDeviceVerified) return { status: 'already_verified' }

    const storedKey = await readVault()
    step(
      'vault.first',
      storedKey === null ? 'empty' : storedKey ? 'key' : 'down'
    )
    if (storedKey) {
      const verified = await verifyWith(storedKey)
      if (verified.status !== 'needs_key') return verified
      // The key opens nothing. If the account has no encryption at all, the
      // device that kept it died before building anything (a tab closed):
      // the key is dead, this device starts over. `saveRecoverySetup`
      // refuses by itself when the account is set up: nothing is replaced
      const freshKey = await encryption.createRecoveryKey()
      const setUp = await encryption.saveRecoverySetup(freshKey)
      step('setUp.afterDeadKey', setUp.ok ? 'ok' : setUp.error)
      if (!setUp.ok) return verified
      await recoveryVault.deleteRecoveryKey()
      const kept = await recoveryVault.saveRecoveryKey(freshKey)
      return kept.ok
        ? { status: 'set_up' }
        : { status: 'set_up_not_saved', recoveryKey: freshKey }
    }

    // A new account: the key is reserved in the vault before anything is
    // created on the server, so that two devices starting at once cannot
    // both create a secret storage (the second would replace the first's
    // default key, and the first's key would open nothing any more). The
    // vault keeps one key per account: the device it refuses adopts the
    // other's. A vault that does not answer keeps nothing: the key is
    // shown to the user instead
    const madeKey = await encryption.createRecoveryKey()
    const reserved =
      storedKey === null
        ? await recoveryVault.saveRecoveryKey(madeKey)
        : { ok: false as const, error: 'request_failed' as const }
    step('vault.reserve', reserved.ok ? 'ok' : reserved.error)
    if (reserved.ok || reserved.error !== 'already_kept') {
      // Refuses by itself when the account already has encryption set up
      const setUp = await encryption.saveRecoverySetup(madeKey)
      step('setUp', setUp.ok ? 'ok' : setUp.error)
      if (setUp.ok) {
        return reserved.ok
          ? { status: 'set_up' }
          : { status: 'set_up_not_saved', recoveryKey: madeKey }
      }
      // Nothing was built: the key reserved opens nothing, let it go
      if (reserved.ok) await recoveryVault.deleteRecoveryKey()
    }
    // The other device reserved its key a moment ago, or set the account up
    // (another client) and is about to keep its key: wait for it before
    // asking the user for a key nobody has yet
    return (
      (await poll(async () => {
        const key = await readVault()
        return key ? verifyWith(key) : null
      })) ?? { status: 'needs_key' }
    )
  }
}

/**
 * - `matches`: the key the vault keeps opens the secret storage.
 * - `stale`: it does not: the encryption was reset elsewhere (#1571).
 * - `unknown`: no key, the vault cannot answer, or the check cannot run.
 */
export type KeptKeyMatch = 'matches' | 'stale' | 'unknown'

export type CheckKeptKey = () => Promise<KeptKeyMatch>

/**
 * Tells whether the key the vault keeps (D14) still opens the secret storage
 * of the account, so that Settings never offers a stale one to copy. Only
 * reads: the device is not verified by it.
 */
export function makeCheckKeptKey(deps: {
  encryption: Pick<Encryption, 'fetchKeyOpensStorage'>
  recoveryVault: RecoveryVault
}): CheckKeptKey {
  return async () => {
    const key = await deps.recoveryVault.fetchRecoveryKey().catch(() => null)
    if (!key) return 'unknown'
    const opens = await deps.encryption
      .fetchKeyOpensStorage(key)
      .catch(() => null)
    if (opens === null) return 'unknown'
    return opens ? 'matches' : 'stale'
  }
}
