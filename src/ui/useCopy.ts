import { useCallback, useEffect, useRef, useState } from 'react'

const COPIED_MS = 2000

/**
 * Copies a text to the clipboard. `isCopied` answers the click for a moment,
 * then the button offers to copy again; `isRefused` stays when the browser
 * refuses (no https, no permission).
 */
export function useCopy(): {
  isCopied: boolean
  isRefused: boolean
  copy: (text: string) => Promise<boolean>
} {
  const [isCopied, setIsCopied] = useState(false)
  const [isRefused, setIsRefused] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(
    () => () => {
      clearTimeout(timer.current)
    },
    []
  )
  const copy = useCallback(async (text: string): Promise<boolean> => {
    try {
      await navigator.clipboard.writeText(text)
    } catch {
      setIsRefused(true)
      return false
    }
    setIsRefused(false)
    setIsCopied(true)
    clearTimeout(timer.current)
    timer.current = setTimeout(() => {
      setIsCopied(false)
    }, COPIED_MS)
    return true
  }, [])
  return { isCopied, isRefused, copy }
}
