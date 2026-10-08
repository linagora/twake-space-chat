import { useEffect, useEffectEvent } from 'react'

/**
 * Puts a setting of the common settings over the one of this device. The
 * choice of the device is set aside in the local storage under `stashKey`,
 * and comes back (`restore`) once the shared one is removed. `shared` is
 * undefined while ToM has not answered: the setting in place stays.
 */
export function useSharedOverride<T extends string>({
  shared,
  stashKey,
  readCurrent,
  restore,
  apply
}: {
  shared: T | null | undefined
  stashKey: string
  readCurrent: () => string
  restore: (stashed: string) => void
  apply: (shared: T) => void
}): void {
  const run = useEffectEvent((value: T | null) => {
    try {
      const local = localStorage.getItem(stashKey)
      if (value && local === null) {
        localStorage.setItem(stashKey, readCurrent())
      }
      if (!value && local !== null) {
        localStorage.removeItem(stashKey)
        restore(local)
      }
    } catch {
      // Storage blocked: nothing is set aside, the shared one still applies
    }
    if (value) apply(value)
  })
  useEffect(() => {
    if (shared !== undefined) run(shared)
  }, [shared])
}
