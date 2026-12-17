import { useEffect, useState } from 'react'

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
