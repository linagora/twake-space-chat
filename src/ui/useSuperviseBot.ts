import { type ReadyAccount, useSession } from '@/app/session'
import { type SessionState } from '@/app/sessionMachine'
import {
  identityOutcome,
  makeSuperviseBot,
  type SuperviseBotResult,
  type SupervisedCredentials
} from '@/application/useCases/superviseBot'

import { useChatApp } from './chatAppContext'

export type SuperviseRequest = Pick<
  SupervisedCredentials,
  'homeserverUrl' | 'userId'
> &
  Partial<SupervisedCredentials>

export function useSuperviseBot(): (
  request: SuperviseRequest
) => Promise<SuperviseBotResult> {
  const session = useSession()
  const { app } = useChatApp()
  return request => {
    const known =
      request.accessToken === undefined || request.deviceId === undefined
        ? knownAccount(session.state, request.userId)
        : undefined
    return known ? identityOutcome(() => unlockOf(known)) : supervise(request)
  }

  function supervise(request: SuperviseRequest): Promise<SuperviseBotResult> {
    let added: ReadyAccount | undefined
    return makeSuperviseBot({
      requestSupervision: async userId =>
        app.bots?.requestSupervision(userId) ?? {
          ok: false,
          error: 'unsupported'
        },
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
    })(request)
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
