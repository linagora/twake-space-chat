import { type ReadyAccount, useSession } from '@/app/session'
import { type SessionState } from '@/app/sessionMachine'
import {
  identityOutcome,
  makeSuperviseBot,
  type SuperviseBotResult,
  type SupervisedCredentials
} from '@/application/useCases/superviseBot'

export type SuperviseRequest = Pick<
  SupervisedCredentials,
  'homeserverUrl' | 'userId'
> &
  Partial<SupervisedCredentials>

export function useSuperviseBot(): (
  request: SuperviseRequest
) => Promise<SuperviseBotResult> {
  const session = useSession()
  return request => {
    const { accessToken, deviceId, ...ids } = request
    if (accessToken === undefined || deviceId === undefined) {
      const known = knownAccount(session.state, ids.userId)
      return known
        ? identityOutcome(() => unlockOf(known))
        : Promise.resolve({ ok: false, error: 'not_supervised_here' })
    }
    let added: ReadyAccount | undefined
    return makeSuperviseBot({
      addAccount: async each => {
        try {
          added = await session.addSupervisedAccount(each)
          return { ok: true }
        } catch (error) {
          return { ok: false, error: (error as Error).message }
        }
      },
      unlockAccount: userId =>
        unlockOf(added ?? knownAccount(session.state, userId))
    })({ ...ids, accessToken, deviceId })
  }
}

function knownAccount(
  state: SessionState,
  userId: string
): ReadyAccount | undefined {
  if (state.status !== 'ready') return undefined
  return state.accounts.find(each => each.userId === userId)
}

async function unlockOf(
  account: ReadyAccount | undefined
): Promise<{ status: string }> {
  const unlock = account?.app.encryption.unlockDevice
  return unlock ? unlock() : { status: 'needs_key' }
}
