import { STORAGE_KEYS } from '@/domain/extensions'
import { randomId } from '@/domain/randomId'

const KEY = STORAGE_KEYS.ssoState

type SsoStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

export function newSsoState(storage: SsoStorage): string {
  const state = randomId()
  storage.setItem(KEY, state)
  return state
}

export function takeSsoState(
  storage: SsoStorage,
  received: string | null
): boolean {
  const expected = storage.getItem(KEY)
  storage.removeItem(KEY)
  return expected !== null && expected === received
}
