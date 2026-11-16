import { type SeenDevices } from '@/application/useCases/newDevices'
import { STORAGE_KEYS } from '@/domain/extensions'

const PREFIX = STORAGE_KEYS.seenDevices

/** The devices of the account this browser has seen (a new one is announced). */
export function seenDevicesOf(userId: string): SeenDevices {
  return {
    read() {
      try {
        const raw = localStorage.getItem(PREFIX + userId)
        const ids: unknown = raw === null ? null : JSON.parse(raw)
        return Array.isArray(ids) ? (ids as string[]) : null
      } catch {
        return null
      }
    },
    write(ids) {
      try {
        localStorage.setItem(PREFIX + userId, JSON.stringify(ids))
      } catch {
        // No storage: the notice comes back at the next start
      }
    }
  }
}
