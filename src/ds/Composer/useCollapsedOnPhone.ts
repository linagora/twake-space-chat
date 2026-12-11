import {
  useEffect,
  useRef,
  useState,
  type FocusEvent,
  type PointerEvent
} from 'react'

import { useIsPhone } from './rowButton'

/** A press this recent explains a blur with no target (iOS: buttons take no focus). */
const PRESS_MS = 600

/** Without a visual viewport (or if the keyboard never shows), expand after this. */
const KEYBOARD_WAIT_MS = 350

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
 * Keyboard first: focusing the field does not expand it at once, or the
 * field would grow under the finger before the keyboard rises. It expands when
 * the visual viewport shrinks (the keyboard is up), or after a short wait.
 * The Android back key hides the keyboard but leaves the focus: once open, the
 * lowest viewport height seen is kept (the keyboard may rise after the wait),
 * and when the viewport grows back above it with nothing typed, the field is
 * blurred and collapses.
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
  isPhone: boolean
  handlers: {
    onFocus: (event: FocusEvent<HTMLElement>) => void
    onBlur: (event: FocusEvent<HTMLElement>) => void
    onPointerDownCapture: (event: PointerEvent<HTMLElement>) => void
    onPointerUpCapture: (event: PointerEvent<HTMLElement>) => void
  }
} {
  const isPhone = useIsPhone()
  const [phase, setPhase] = useState<'idle' | 'focusing' | 'open'>('idle')
  const root = useRef<HTMLElement | null>(null)
  const pressedAt = useRef(-Infinity)
  useEffect(() => {
    if (phase === 'idle') return
    const viewport = window.visualViewport
    const base = viewport?.height ?? 0
    if (phase === 'focusing') {
      const open = (): void => {
        setPhase('open')
      }
      const timer = setTimeout(open, KEYBOARD_WAIT_MS)
      const onResize = (): void => {
        if (viewport && viewport.height < base) open()
      }
      viewport?.addEventListener('resize', onResize)
      return () => {
        clearTimeout(timer)
        viewport?.removeEventListener('resize', onResize)
      }
    }
    // Open: the keyboard going away with nothing typed is the back key. The
    // keyboard may rise after we opened (fallback delay), so keep the lowest
    // height seen: a shrink lowers it, only a growth above it is the back key.
    let lowest = base
    const onResize = (): void => {
      if (!viewport) return
      if (viewport.height < lowest) {
        lowest = viewport.height
        return
      }
      if (hasContent || viewport.height <= lowest) return
      const active = document.activeElement
      if (root.current?.contains(active) && active instanceof HTMLElement)
        active.blur()
      setPhase('idle')
    }
    viewport?.addEventListener('resize', onResize)
    return () => {
      viewport?.removeEventListener('resize', onResize)
    }
  }, [phase, hasContent])
  const press = (): void => {
    pressedAt.current = Date.now()
  }
  return {
    isCollapsed: isPhone && !isClassic && phase !== 'open' && !hasContent,
    isPhone,
    handlers: {
      onFocus: event => {
        root.current = event.currentTarget
        setPhase(current => (current === 'idle' ? 'focusing' : current))
      },
      onBlur: event => {
        const to = event.relatedTarget
        // Inside the composer, or in what it opened: still in use
        if (to?.closest(PORTALED) || event.currentTarget.contains(to)) return
        if (Date.now() - pressedAt.current < PRESS_MS) return
        setPhase('idle')
      },
      onPointerDownCapture: press,
      onPointerUpCapture: press
    }
  }
}
