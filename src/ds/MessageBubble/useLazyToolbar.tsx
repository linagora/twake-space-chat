// Local design system: which message the reader is engaged with, so that only
// that one mounts its hover toolbar (performance, 2026-12-04: a toolbar a
// message cost some 600 React fibers and 50 DOM nodes, hidden by CSS alone).
import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type FocusEvent,
  type PointerEvent,
  type ReactNode
} from 'react'
import { flushSync } from 'react-dom'

import { CANNOT_HOVER } from '../hover'

/** What the row of a message listens to; spread on it. */
interface RowEvents {
  onPointerDownCapture: (event: PointerEvent<HTMLElement>) => void
  onPointerEnter: (event: PointerEvent<HTMLElement>) => void
  onPointerLeave: () => void
  onFocus: (event: FocusEvent<HTMLElement>) => void
  onBlur: (event: FocusEvent<HTMLElement>) => void
}

/** Tells the message that something of its toolbar (a menu) is open. */
const HoldEngaged = createContext<(isHeld: boolean) => void>(() => undefined)

/** A finger or a stylus: no pointer to wait for, the toolbar stays mounted (long press, D634). */
const cannotHover = (): boolean =>
  typeof window.matchMedia === 'function' &&
  window.matchMedia(CANNOT_HOVER.replace('@media ', '')).matches

/**
 * The events of the row that tell the pointer and the focus: a finger held
 * (a hybrid screen: a touch has no hover) must find the toolbar, whose « … »
 * the long press opens (D634); the focus leaves only once it is out of the
 * row (a menu, in a portal, has its own hold).
 */
function eventsOf(
  rowRef: { current: HTMLElement | null },
  ensure: () => void,
  setPointed: (isPointed: boolean) => void,
  setFocused: (isFocused: boolean) => void
): RowEvents {
  return {
    onPointerDownCapture: event => {
      rowRef.current = event.currentTarget
      if (event.pointerType !== 'mouse') ensure()
    },
    onPointerEnter: event => {
      rowRef.current = event.currentTarget
      setPointed(true)
    },
    onPointerLeave: () => {
      setPointed(false)
    },
    onFocus: event => {
      rowRef.current = event.currentTarget
      setFocused(true)
    },
    onBlur: event => {
      if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false)
    }
  }
}

/** The toolbar, told how to keep its message engaged when it is deferred. */
function mounted(
  toolbar: ReactNode,
  isLazy: boolean,
  hold: (isHeld: boolean) => void
): ReactNode {
  return isLazy ? <HoldEngaged value={hold}>{toolbar}</HoldEngaged> : toolbar
}

/**
 * The toolbar of a message, mounted for the message the reader is engaged
 * with: the pointer is on it, the keyboard on or in it, or a menu of its
 * toolbar is open. Until then `idleToolbar` fills its place.
 *
 * How it works: three small states, set by the events of the row (pointer
 * enter and leave, focus and blur with a check that the focus stays inside)
 * and by `HoldEngaged`, which the toolbar calls while a menu is open (the
 * menu is drawn in a portal, where the pointer and the focus may leave the
 * row). Without `idleToolbar` (or a toolbar), or on a screen that cannot
 * hover (a finger long-presses the message, D634), the toolbar is always
 * there and `rowEvents` is empty. `ensure` mounts it at once, for a right
 * click or a finger that has not been preceded by a hover.
 *
 * Used by: MessageBubble.
 */
export function useLazyToolbar(
  toolbar: ReactNode,
  idleToolbar: ReactNode
): {
  slot: ReactNode
  rowEvents: Partial<RowEvents>
  ensure: () => void
} {
  // A toolbar that renders nothing (null, false) leaves the slot empty, as before
  const isLazy = idleToolbar !== undefined && Boolean(toolbar)
  const [isPointed, setPointed] = useState(false)
  const [isFocused, setFocused] = useState(false)
  const [isHeld, setHeld] = useState(false)
  const rowRef = useRef<HTMLElement | null>(null)
  // Asked once per message, not at every render
  const [isTouch] = useState(cannotHover)
  // No pointerleave comes while a menu backdrop covers the row (right click,
  // touch): when the hold ends, the pointer counts only if it is still on it
  const hold = (isHeld: boolean): void => {
    setHeld(isHeld)
    if (!isHeld && !rowRef.current?.matches(':hover')) setPointed(false)
  }
  const isEngaged = [!isLazy, isTouch, isPointed, isFocused, isHeld].includes(
    true
  )
  // At once, before the event goes on: a right click, or a finger, looks for
  // the « … » of the message in the same event
  const ensure = (): void => {
    if (!isEngaged)
      flushSync(() => {
        setPointed(true)
      })
  }
  return {
    slot: !isLazy || isEngaged ? mounted(toolbar, isLazy, hold) : idleToolbar,
    rowEvents: isLazy ? eventsOf(rowRef, ensure, setPointed, setFocused) : {},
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
    hold(true)
    return () => {
      hold(false)
    }
  }, [isHeld, hold])
}
