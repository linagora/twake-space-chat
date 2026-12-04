// Local design system: which message the reader is engaged with, so that only
// that one mounts its hover toolbar (performance, 2026-12-04: a toolbar a
// message cost some 600 React fibers and 50 DOM nodes, hidden by CSS alone).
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

/** Tells the message that something of its toolbar (a menu) is open. */
const HoldEngaged = createContext<(isHeld: boolean) => void>(() => undefined)

/** A finger or a stylus: no pointer to wait for, the toolbar stays mounted (long press, D634). */
const cannotHover = (): boolean =>
  typeof window.matchMedia === 'function' &&
  window.matchMedia(CANNOT_HOVER.replace('@media ', '')).matches

/** A message whose toolbar is always there listens to nothing. */
const subscribeNothing = (): (() => void) => () => undefined

/**
 * The toolbar of a message, mounted for the message the reader is engaged
 * with: the pointer is on it, the keyboard on or in it, or a menu of its
 * toolbar is open. Until then `idleToolbar` fills its place.
 *
 * How it works: which message the pointer and the focus are on is one value
 * for the whole page (`engagedMessage`, native events delegated to the
 * document); each message subscribes with `useSyncExternalStore` and asks
 * « is it me? », so a move re-renders the message left and the one entered,
 * never the list. `isHeld` is set through `HoldEngaged`, which the toolbar
 * calls while a menu is open (drawn in a portal, where the pointer and the
 * focus leave the row). Without `idleToolbar` (or a toolbar), or on a screen
 * that cannot hover (a finger long-presses the message, D634), the toolbar is
 * always there. `ensure` mounts it at once, for a right click that has not
 * been preceded by a hover.
 *
 * Used by: MessageBubble, which puts `rowRef` on the row marked `data-message`.
 */
export function useLazyToolbar(
  toolbar: ReactNode,
  idleToolbar: ReactNode
): {
  slot: ReactNode
  rowRef: RefObject<HTMLElement | null>
  ensure: () => void
} {
  const hasToolbar = idleToolbar !== undefined && Boolean(toolbar)
  // Asked once per message, not at every render
  const [isTouch] = useState(cannotHover)
  const isLazy = hasToolbar && !isTouch
  const [isHeld, setHeld] = useState(false)
  const rowRef = useRef<HTMLElement | null>(null)
  const isEngagedNow = useSyncExternalStore(
    isLazy ? subscribeEngaged : subscribeNothing,
    () => isEngagedRow(rowRef.current)
  )
  const isMounted = !isLazy || isEngagedNow || isHeld
  // At once, before the event goes on: a right click looks for the « … » of
  // the message in the same event (nothing renders when it is pointed already)
  const ensure = (): void => {
    flushSync(() => {
      point(rowRef.current)
    })
  }
  // No toolbar (null, false) is never wrapped: the slot stays empty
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

/**
 * Keeps the message engaged while `isHeld` (a menu, a picker or a dialog of
 * its toolbar is open), whatever the pointer and the focus do.
 *
 * Used by: MessageToolbarFor.
 */
export function useHoldEngaged(isHeld: boolean): void {
  const hold = useContext(HoldEngaged)
  useEffect(() => {
    if (!isHeld) return
    // The menu covers the page: the pointer is on it, not on the message
    point(null)
    hold(true)
    return () => {
      hold(false)
    }
  }, [isHeld, hold])
}
