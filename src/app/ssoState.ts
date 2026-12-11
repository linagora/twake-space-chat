import { STORAGE_KEYS } from '@/domain/extensions'
import { randomId } from '@/domain/randomId'

const KEY = STORAGE_KEYS.ssoState

type SsoStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

/**
 * A fresh state for the SSO redirect, kept in `storage` (the tab's): only the
 * tab that asked for a sign-in accepts its callback (D4, login CSRF).
 */
export function newSsoState(storage: SsoStorage): string {
  const state = randomId()
  storage.setItem(KEY, state)
  return state
}

/** True once for the state that `newSsoState` stored; it is spent either way. */
export function takeSsoState(
  storage: SsoStorage,
  received: string | null
): boolean {
  const expected = storage.getItem(KEY)
  storage.removeItem(KEY)
  return expected !== null && expected === received
}
