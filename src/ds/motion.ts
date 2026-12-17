import { useEffect, useState, type AnimationEvent } from 'react'

import { keyframes } from '@linagora/twake-mui'

export const EASE_OUT = 'cubic-bezier(0.23, 1, 0.32, 1)'
export const EASE_DRAWER = 'cubic-bezier(0.32, 0.72, 0, 1)'

export const MENU_TIMEOUT = { enter: 150, exit: 0 }

export const UNFOLD = { timeout: 200, easing: EASE_OUT }

export const CHEVRON_TURN = {
  '& svg': { transition: `transform ${String(UNFOLD.timeout)}ms ${EASE_OUT}` }
}

export function prefersReducedMotion(): boolean {
  return (
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  )
}

export const arriving = (
  transform: string,
  ms: number,
  ease: string = EASE_OUT
): object => ({
  animation: `${keyframes({ from: { opacity: 0, transform } })} ${String(ms)}ms ${ease} backwards`
})

export const UNFOLD_ENTER_MS = 220
export const UNFOLD_EXIT_MS = 140
const UNFOLD_EXIT_GRACE_MS = 50

export const PRESS_MS = 140
export const pressable = {
  transition: `transform ${String(PRESS_MS)}ms ${EASE_OUT}, background-color 150ms`,
  '&:active:not(.Mui-disabled)': { transform: 'scale(0.97)' },
  '@media (prefers-reduced-motion: reduce)': {
    '&:active:not(.Mui-disabled)': { transform: 'none' }
  }
} as const

const unfoldFrames = {
  hidden: { opacity: 0, maxWidth: 0, overflow: 'hidden' },
  shown: { opacity: 1, maxWidth: '800px', overflow: 'hidden' }
} as const

export const unfolding = {
  whiteSpace: 'nowrap',
  flex: 'none',
  animation: `${keyframes({ from: unfoldFrames.hidden, to: unfoldFrames.shown })} ${String(UNFOLD_ENTER_MS)}ms ${EASE_OUT} backwards`,
  '&[data-closing="true"]': {
    pointerEvents: 'none',
    animation: `${keyframes({ from: unfoldFrames.shown, to: unfoldFrames.hidden })} ${String(UNFOLD_EXIT_MS)}ms ${EASE_OUT} forwards`
  },
  '@media (prefers-reduced-motion: reduce)': { animation: 'none' }
} as const

export function useUnfold(isOpen: boolean): {
  isMounted: boolean
  props: object
} {
  const [isMounted, setMounted] = useState(isOpen)
  if (isOpen && !isMounted) setMounted(true)
  const isClosing = isMounted && !isOpen
  const isInstant = isClosing && prefersReducedMotion()
  if (isInstant) setMounted(false)
  useEffect(() => {
    if (!isClosing) return undefined
    const timer = setTimeout(() => {
      setMounted(false)
    }, UNFOLD_EXIT_MS + UNFOLD_EXIT_GRACE_MS)
    return () => {
      clearTimeout(timer)
    }
  }, [isClosing])
  return {
    isMounted: isMounted && !isInstant,
    props: isClosing
      ? {
          'data-closing': 'true',
          'aria-hidden': true,
          inert: true,
          onAnimationEnd: (event: AnimationEvent<HTMLElement>) => {
            if (event.target === event.currentTarget) setMounted(false)
          }
        }
      : {}
  }
}

export function useHasChanged(value: unknown): boolean {
  const [first] = useState(value)
  const [hasChanged, setHasChanged] = useState(false)
  if (!hasChanged && value !== first) setHasChanged(true)
  return hasChanged
}
