import { ignoreExpected } from '@/domain/expected'
import { STORAGE_KEYS } from '@/domain/extensions'

export function followSystemByDefault(): void {
  try {
    if (localStorage.getItem(STORAGE_KEYS.themeMode) === null) {
      localStorage.setItem(STORAGE_KEYS.themeMode, 'system')
    }
  } catch (error) {
    ignoreExpected(error, 'storage blocked: twake-mui keeps its light theme')
  }
}
