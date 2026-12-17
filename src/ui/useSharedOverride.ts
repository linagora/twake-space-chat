import { useEffect, useEffectEvent } from 'react'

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
