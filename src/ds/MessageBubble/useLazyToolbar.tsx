import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
  type RefObject
} from 'react'
import { flushSync } from 'react-dom'

import { CANNOT_HOVER } from '../hover'
import { isEngagedRow, point, subscribeEngaged } from './engagedMessage'

const HoldEngaged = createContext<(isHeld: boolean) => void>(() => undefined)

const cannotHover = (): boolean =>
  typeof window.matchMedia === 'function' &&
  window.matchMedia(CANNOT_HOVER.replace('@media ', '')).matches

const subscribeNothing = (): (() => void) => () => undefined

export function useLazyToolbar(
  toolbar: ReactNode,
  idleToolbar: ReactNode
): {
  slot: ReactNode
  rowRef: RefObject<HTMLElement | null>
  ensure: () => void
} {
  const hasToolbar = idleToolbar !== undefined && Boolean(toolbar)
  const [isTouch] = useState(cannotHover)
  const isLazy = hasToolbar && !isTouch
  const [isHeld, setHeld] = useState(false)
  const rowRef = useRef<HTMLElement | null>(null)
  const isEngagedNow = useSyncExternalStore(
    isLazy ? subscribeEngaged : subscribeNothing,
    () => isEngagedRow(rowRef.current)
  )
  const isMounted = !isLazy || isEngagedNow || isHeld
  const ensure = (): void => {
    flushSync(() => {
      point(rowRef.current)
    })
  }
  const shown = isMounted ? toolbar : idleToolbar
  return {
    slot:
      hasToolbar && isMounted ? (
        <HoldEngaged value={setHeld}>{toolbar}</HoldEngaged>
      ) : (
        shown
      ),
    rowRef,
    ensure
  }
}

export function useHoldEngaged(isHeld: boolean): void {
  const hold = useContext(HoldEngaged)
  useEffect(() => {
    if (!isHeld) return
    point(null)
    hold(true)
    return () => {
      hold(false)
    }
  }, [isHeld, hold])
}
