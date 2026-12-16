import { type ReadyAccount, useSession } from '@/app/session'
import { type SessionState } from '@/app/sessionMachine'
import {
  identityOutcome,
  makeSuperviseBot,
  type SuperviseBotResult,
  type SupervisedCredentials
} from '@/application/useCases/superviseBot'

/** A new bot (its credentials), or one that exists (its id alone). */
export type SuperviseRequest = Pick<
  SupervisedCredentials,
  'homeserverUrl' | 'userId'
> &
  Partial<SupervisedCredentials>

/**
 * Adds a new bot as an account of Chat and sets its encryption up on its own
 * app (D946): the session adds it read only, then the device is unlocked as
 * a new account's is (recovery key reserved in ToM, then saved).
 *
 * How it works: with credentials, `makeSuperviseBot` with the session's
 * `addSupervisedAccount` and the `unlockDevice` of the app of that account.
 * With an id alone (a bot that exists), the account must already be in this
 * browser: it is unlocked as the idempotent path does; otherwise the answer
 * is `not_supervised_here`, since only the browser that created the bot
 * holds its SUPERVISION credentials.
 *
 * Used by: SettingsScreen, for Settings › Bots.
 */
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

/** A bot added before: read when asked, not at render. */
function knownAccount(
  state: SessionState,
  userId: string
): ReadyAccount | undefined {
  if (state.status !== 'ready') return undefined
  return state.accounts.find(each => each.userId === userId)
}

/** The unlock of the account's own app; `needs_key` when it has none. */
async function unlockOf(
  account: ReadyAccount | undefined
): Promise<{ status: string }> {
  const unlock = account?.app.encryption.unlockDevice
  return unlock ? unlock() : { status: 'needs_key' }
}
