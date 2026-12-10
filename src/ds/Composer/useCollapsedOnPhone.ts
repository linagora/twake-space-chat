import { useRef, useState, type FocusEvent, type PointerEvent } from 'react'

import { useIsPhone } from './rowButton'

/** A press this recent explains a blur with no target (iOS: buttons take no focus). */
const PRESS_MS = 600

/** What opens from the composer lives in a portal: a menu, a picker, a dialog. */
const PORTALED = '[role="presentation"], [role="dialog"], [role="menu"]'

/**
 * On a phone the composer of the `new` layout is one row (« + », the field,
 * the microphone) until it is used: the field has the focus, or something is
 * in it. Elsewhere it is never collapsed.
 *
 * How it works: React's `onFocus` / `onBlur` bubble (also from portals, so a
 * menu or a picker opened from the composer counts as inside). A blur with
 * no target is a tap on a button on iOS, or a tap outside: it is told apart by
 * a pointer press inside the composer a moment before (captured on the
 * root, before the blur), so the press is never swallowed by the collapse.
 *
 * Used by: Composer.
 */
export function useCollapsedOnPhone({
  isClassic,
  hasContent
}: {
  isClassic: boolean
  /** Text, a file, a reply or an edit, a preview, an open tool: stays open. */
  hasContent: boolean
}): {
  isCollapsed: boolean
  handlers: {
    onFocus: () => void
    onBlur: (event: FocusEvent<HTMLElement>) => void
    onPointerDownCapture: (event: PointerEvent<HTMLElement>) => void
    onPointerUpCapture: (event: PointerEvent<HTMLElement>) => void
  }
} {
  const isPhone = useIsPhone()
  const [isWithin, setIsWithin] = useState(false)
  const pressedAt = useRef(-Infinity)
  const press = (): void => {
    pressedAt.current = Date.now()
  }
  return {
    isCollapsed: isPhone && !isClassic && !isWithin && !hasContent,
    handlers: {
      onFocus: () => {
        setIsWithin(true)
      },
      onBlur: event => {
        const to = event.relatedTarget
        // Inside the composer, or in what it opened: still in use
        if (to?.closest(PORTALED) || event.currentTarget.contains(to)) return
        if (Date.now() - pressedAt.current < PRESS_MS) return
        setIsWithin(false)
      },
      onPointerDownCapture: press,
      onPointerUpCapture: press
    }
  }
}
