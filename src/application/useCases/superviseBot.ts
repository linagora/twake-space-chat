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
      error: 'too_many_accounts' | 'identity_failed'
    }

const READY = new Set<UnlockDeviceOutcome['status']>([
  'already_verified',
  'verified_from_vault',
  'set_up'
])

type Request = Pick<SupervisedCredentials, 'homeserverUrl' | 'userId'> &
  Partial<SupervisedCredentials>

export function makeSuperviseBot(deps: {
  requestSupervision: (
    userId: string
  ) => Promise<
    | { ok: true; accessToken: string; deviceId: string }
    | { ok: false; error: string }
  >
  addAccount: (
    credentials: SupervisedCredentials
  ) => Promise<{ ok: true } | { ok: false; error: string }>
  unlockAccount: (userId: string) => Promise<{ status: string }>
}): (request: Request) => Promise<SuperviseBotResult> {
  return async request => {
    let credentials = request as SupervisedCredentials
    if (request.accessToken === undefined || request.deviceId === undefined) {
      // This page holds no account for the bot: the side service issues a
      // fresh supervision device to its owner.
      const issued = await deps
        .requestSupervision(request.userId)
        .catch(() => null)
      if (!issued?.ok) return { ok: false, error: 'identity_failed' }
      credentials = {
        homeserverUrl: request.homeserverUrl,
        userId: request.userId,
        accessToken: issued.accessToken,
        deviceId: issued.deviceId
      }
    }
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
