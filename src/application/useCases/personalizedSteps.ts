import { type AccountPrefs } from '@/application/ports/AccountPrefs'
import { type RoomRequestError } from '@/application/ports/ChatRepository'
import { type Result } from '@/domain/result'

export type FetchPersonalizedSteps = () => Promise<string[]>

/** The steps of the first-run dialog the account has seen, on any browser. */
export function makeFetchPersonalizedSteps(deps: {
  accountPrefs: Pick<AccountPrefs, 'fetchPersonalizedSteps'>
}): FetchPersonalizedSteps {
  return () => deps.accountPrefs.fetchPersonalizedSteps()
}

export type SavePersonalizedSteps = (
  seen: string[]
) => Promise<Result<RoomRequestError>>

/** Keeps the steps seen in the account data; no event: closing the dialog is already counted. */
export function makeSavePersonalizedSteps(deps: {
  accountPrefs: Pick<AccountPrefs, 'savePersonalizedSteps'>
}): SavePersonalizedSteps {
  return seen => deps.accountPrefs.savePersonalizedSteps(seen)
}
