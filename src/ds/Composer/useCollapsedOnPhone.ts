import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FocusEvent,
  type PointerEvent
} from 'react'

import { useIsPhone, useIsRealPhone } from './rowButton'
import { useFoldAfterRelease } from './useFoldAfterRelease'

type Phase = 'idle' | 'focusing' | 'open'

const PRESS_MS = 600

const KEYBOARD_WAIT_MS = 350

const FIELD = '[role="textbox"], textarea'

const PORTALED = '[role="presentation"], [role="dialog"], [role="menu"]'

export function useCollapsedOnPhone({ hasContent }: { hasContent: boolean }): {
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
  // No on-screen keyboard in a phone sized area of a wide page: the keyboard
  // wait and the visualViewport fold are for a real phone only.
  const isRealPhone = useIsRealPhone()
  const isSizedOnly = isPhone && !isRealPhone
  const [phase, setPhase] = useState<Phase>('idle')
  const root = useRef<HTMLElement | null>(null)
  // Stable, as the effect of useFoldAfterRelease would restart on a new one.
  const foldNow = useCallback(() => {
    setPhase('idle')
  }, [])
  const fold = useFoldAfterRelease(isSizedOnly, root, foldNow)
  const pressedAt = useRef(-Infinity)
  useEffect(() => {
    if (phase === 'idle' || isSizedOnly) return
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
  }, [phase, hasContent, isSizedOnly])
  const press = (): void => {
    pressedAt.current = Date.now()
  }
  return {
    isCollapsed: isPhone && phase !== 'open' && !hasContent,
    isPhone,
    handlers: {
      onFocus: event => {
        root.current = event.currentTarget
        fold.cancel()
        if (isSizedOnly) {
          // The focus given on opening keeps the single row.
          if (!event.target.matches(FIELD)) setPhase('open')
          return
        }
        setPhase(current => (current === 'idle' ? 'focusing' : current))
      },
      onBlur: event => {
        const to = event.relatedTarget
        const portal = to?.closest(PORTALED)
        // The thread window is itself a dialog, which is not a portal beside
        // the composer.
        const isBeside =
          portal && !(isSizedOnly && portal.contains(event.currentTarget))
        if (isBeside || event.currentTarget.contains(to)) return
        if (isSizedOnly) {
          fold.foldWhenFree()
          return
        }
        if (Date.now() - pressedAt.current < PRESS_MS) return
        setPhase('idle')
      },
      onPointerDownCapture: event => {
        press()
        if (
          isSizedOnly &&
          event.target instanceof Element &&
          event.target.closest(FIELD)
        )
          setPhase('open')
      },
      onPointerUpCapture: press
    }
  }
}
