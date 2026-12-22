import { type AccountPrefs } from '@/application/ports/AccountPrefs'
import { type RoomRequestError } from '@/application/ports/ChatRepository'
import { type Result } from '@/domain/result'

export type FetchPersonalizedSteps = () => Promise<string[]>

export function makeFetchPersonalizedSteps(deps: {
  accountPrefs: Pick<AccountPrefs, 'fetchPersonalizedSteps'>
}): FetchPersonalizedSteps {
  return () => deps.accountPrefs.fetchPersonalizedSteps()
}

export type SavePersonalizedSteps = (
  seen: string[]
) => Promise<Result<RoomRequestError>>

export function makeSavePersonalizedSteps(deps: {
  accountPrefs: Pick<AccountPrefs, 'savePersonalizedSteps'>
}): SavePersonalizedSteps {
  return seen => deps.accountPrefs.savePersonalizedSteps(seen)
}
