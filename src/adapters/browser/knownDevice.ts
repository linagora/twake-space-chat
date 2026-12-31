import { deviceIdStorageKey } from '@/adapters/matrix/matrixLogin'

// Kept from a sign-in until the sign-out: an account is about to start.
export function hasKnownDevice(): boolean {
  const prefix = deviceIdStorageKey('')
  return Array.from({ length: localStorage.length }, (_, index) =>
    localStorage.key(index)
  ).some(key => key?.startsWith(prefix))
}
