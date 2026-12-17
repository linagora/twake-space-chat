import { type UnlockDeviceOutcome } from './unlockDevice'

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

const READY = new Set<UnlockDeviceOutcome['status']>([
  'already_verified',
  'verified_from_vault',
  'set_up'
])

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
