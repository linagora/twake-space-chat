import { useState } from 'react'

/**
 * `false` until `isOpen` was true once, then `true` for good: a menu or a
 * dialog is built at its first opening, and stays so for its exit animation.
 */
export function useOpenedOnce(isOpen: boolean): boolean {
  const [wasOpened, setWasOpened] = useState(isOpen)
  if (isOpen && !wasOpened) setWasOpened(true)
  return wasOpened || isOpen
}
