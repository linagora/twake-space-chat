import {
  useEffect,
  useRef,
  useState,
  type FocusEvent,
  type PointerEvent
} from 'react'

import { useIsPhone } from './rowButton'

const PRESS_MS = 600

const KEYBOARD_WAIT_MS = 350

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
    isCollapsed: isPhone && phase !== 'open' && !hasContent,
    isPhone,
    handlers: {
      onFocus: event => {
        root.current = event.currentTarget
        setPhase(current => (current === 'idle' ? 'focusing' : current))
      },
      onBlur: event => {
        const to = event.relatedTarget
        if (to?.closest(PORTALED) || event.currentTarget.contains(to)) return
        if (Date.now() - pressedAt.current < PRESS_MS) return
        setPhase('idle')
      },
      onPointerDownCapture: press,
      onPointerUpCapture: press
    }
  }
}
