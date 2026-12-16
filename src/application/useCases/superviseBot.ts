import { type UnlockDeviceOutcome } from './unlockDevice'

/** The SUPERVISION device of a new bot, from Settings › Bots (D945). */
export interface SupervisedCredentials {
  homeserverUrl: string
  userId: string
  deviceId: string
  accessToken: string
}

export type SuperviseBotResult =
  | { ok: true }
  | {
      ok: false
      error: 'too_many_accounts' | 'identity_failed' | 'not_supervised_here'
    }

// `set_up_not_saved` is not ready: the recovery key exists nowhere else, so
// the bot would get its token with an identity the owner could lose
const READY = new Set<UnlockDeviceOutcome['status']>([
  'already_verified',
  'verified_from_vault',
  'set_up'
])

/**
 * Adds a new bot as an account of Chat, sets its encryption up on that device
 * as a new account does, and only then says « ready »: Settings may then ask
 * for the AGENT token. Idempotent: a bot already added goes on to the
 * encryption.
 *
 * Used by: Settings › Bots (SettingsScreen).
 */
export function makeSuperviseBot(deps: {
  addAccount: (
    credentials: SupervisedCredentials
  ) => Promise<{ ok: true } | { ok: false; error: string }>
  unlockAccount: (userId: string) => Promise<{ status: string }>
}): (credentials: SupervisedCredentials) => Promise<SuperviseBotResult> {
  return async credentials => {
    const added = await deps.addAccount(credentials)
    if (!added.ok && added.error !== 'account_already_added') {
      return {
        ok: false,
        error:
          added.error === 'too_many_accounts'
            ? 'too_many_accounts'
            : 'identity_failed'
      }
    }
    return identityOutcome(() => deps.unlockAccount(credentials.userId))
  }
}

/**
 * Runs the unlock of an account and says whether its identity is ready: a
 * status that leaves it unusable, or an unlock that throws, is not.
 *
 * Used by: makeSuperviseBot, useSuperviseBot (a bot already in this browser).
 */
export async function identityOutcome(
  unlock: () => Promise<{ status: string }>
): Promise<SuperviseBotResult> {
  try {
    const { status } = await unlock()
    return READY.has(status as UnlockDeviceOutcome['status'])
      ? { ok: true }
      : { ok: false, error: 'identity_failed' }
  } catch {
    return { ok: false, error: 'identity_failed' }
  }
}
