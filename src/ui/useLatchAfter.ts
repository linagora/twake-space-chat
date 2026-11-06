import { useEffect, useState } from 'react'

/**
 * Turns true once `condition` has held for `ms` milliseconds, and stays true.
 *
 * How it works: an Effect starts a timer while the condition holds and clears
 * it when the condition drops before the end (the Effect's cleanup), so only
 * an unbroken wait counts; the state never goes back to false.
 *
 * Used by: ChatPane (how long a room may take to arrive, how long the
 * conversation may load before it says something is wrong).
 */
export function useLatchAfter(condition: boolean, ms: number): boolean {
  const [isLatched, setIsLatched] = useState(false)
  useEffect(() => {
    if (!condition) return
    const timer = setTimeout(() => {
      setIsLatched(true)
    }, ms)
    return () => {
      clearTimeout(timer)
    }
  }, [condition, ms])
  return isLatched
}
