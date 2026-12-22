import { type Encryption } from '@/application/ports/Encryption'
import { type RecoveryVault } from '@/application/ports/RecoveryVault'

export type UnlockDeviceOutcome =
  | { status: 'already_verified' }
  | { status: 'verified_from_vault' }
  // also the device that lost a start race and took the key of the other
  | { status: 'set_up' }
  | { status: 'set_up_not_saved'; recoveryKey: string }
  | { status: 'needs_key' }

export type UnlockDevice = () => Promise<UnlockDeviceOutcome>

const VAULT_WAIT_MS = 20_000
const VAULT_POLL_MS = 1000

export function makeUnlockDevice(deps: {
  encryption: Pick<
    Encryption,
    | 'createRecoveryKey'
    | 'fetchDeviceSecurity'
    | 'saveDeviceVerification'
    | 'saveRecoverySetup'
  >
  recoveryVault: RecoveryVault
  wait?: (ms: number) => Promise<void>
  onStep?: (step: string, detail: string) => void
}): UnlockDevice {
  const { encryption, recoveryVault } = deps
  const step = deps.onStep ?? ((): void => undefined)
  const wait =
    deps.wait ?? (ms => new Promise(resolve => setTimeout(resolve, ms)))

  const poll = async <T>(
    attempt: (waited: number) => Promise<T | null>
  ): Promise<T | null> => {
    for (let waited = 0; ; waited += VAULT_POLL_MS) {
      const value = await attempt(waited)
      if (value !== null || waited >= VAULT_WAIT_MS) return value
      await wait(VAULT_POLL_MS)
    }
  }

  const verifyWith = async (key: string): Promise<UnlockDeviceOutcome> =>
    (await poll<UnlockDeviceOutcome>(async waited => {
      const verified = await encryption.saveDeviceVerification(key, {
        createMissingBackup: waited >= VAULT_WAIT_MS
      })
      step('verify', verified.ok ? 'ok' : verified.error)
      if (verified.ok) return { status: 'verified_from_vault' }
      return verified.error === 'invalid_key' ? { status: 'needs_key' } : null
    })) ?? { status: 'needs_key' }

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

    const madeKey = await encryption.createRecoveryKey()
    const reserved =
      storedKey === null
        ? await recoveryVault.saveRecoveryKey(madeKey)
        : { ok: false as const, error: 'request_failed' as const }
    step('vault.reserve', reserved.ok ? 'ok' : reserved.error)
    if (reserved.ok || reserved.error !== 'already_kept') {
      const setUp = await encryption.saveRecoverySetup(madeKey)
      step('setUp', setUp.ok ? 'ok' : setUp.error)
      if (setUp.ok) {
        return reserved.ok
          ? { status: 'set_up' }
          : { status: 'set_up_not_saved', recoveryKey: madeKey }
      }
      if (reserved.ok) await recoveryVault.deleteRecoveryKey()
    }
    return (
      (await poll(async () => {
        const key = await readVault()
        return key ? verifyWith(key) : null
      })) ?? { status: 'needs_key' }
    )
  }
}

export type KeptKeyMatch = 'matches' | 'stale' | 'unknown'

export type CheckKeptKey = () => Promise<KeptKeyMatch>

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
