import { ignoreExpected } from '@/domain/expected'
import { STORAGE_KEYS } from '@/domain/extensions'

const keyOf = (accountKey: string): string =>
  `${STORAGE_KEYS.forumHideDone}:${accountKey}`

export function readHideDone(accountKey: string): boolean {
  try {
    return localStorage.getItem(keyOf(accountKey)) === '1'
  } catch (error) {
    ignoreExpected(error, 'blocked storage reads as off')
    return false
  }
}

export function writeHideDone(accountKey: string, isOn: boolean): void {
  try {
    if (isOn) localStorage.setItem(keyOf(accountKey), '1')
    else localStorage.removeItem(keyOf(accountKey))
  } catch (error) {
    ignoreExpected(error, 'blocked storage keeps the choice for this tab only')
  }
}
