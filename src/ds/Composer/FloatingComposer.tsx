import {
  useLayoutEffect,
  useRef,
  type ReactElement,
  type ReactNode
} from 'react'

import { Box } from '@linagora/twake-mui'

import { useDense } from '@/ds/Density/Density'

import { useIsPhone } from './rowButton'
import { type ComposerLayout } from './types'
import { COMPOSER_FLOATS_ATTR, COMPOSER_HEIGHT_VAR } from '../Timeline/Timeline'

/**
 * Does the composer float over the conversation? In the `new` layout, at
 * every width (as the designer draws it, Swann 2026-12-11); the classic
 * layout never floats.
 *
 * Used by: ChatPaneFooter.
 */
export function useIsFloating(layout: ComposerLayout): boolean {
  return layout === 'new'
}

/**
 * The conversation scrolls behind the composer: this box keeps the composer
 * above the timeline and tells the timeline how tall it is. From 769 px up
 * it stands 16 px (8 px in Compact) from the sides and the bottom, a card
 * (padding of this box, so the timeline's room counts it).
 *
 * How it works: a ResizeObserver (not a scroll or render loop) writes the
 * height in a CSS variable of the parent, which the timeline, its sibling,
 * reads for the room it keeps under its last message and for its fade. The
 * variable is set only while `isFloating`, so a classic composer is untouched.
 *
 * Used by: ChatPaneFooter (the composer of the room).
 */
export function FloatingComposer({
  isFloating,
  children
}: {
  isFloating: boolean
  children: ReactNode
}): ReactElement {
  const box = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const element = box.current
    const parent = element?.parentElement
    if (!isFloating || !element || !parent) return
    parent.setAttribute(COMPOSER_FLOATS_ATTR, '')
    const observer = new ResizeObserver(() => {
      parent.style.setProperty(
        COMPOSER_HEIGHT_VAR,
        `${String(element.offsetHeight)}px`
      )
    })
    observer.observe(element)
    return () => {
      observer.disconnect()
      parent.style.removeProperty(COMPOSER_HEIGHT_VAR)
      parent.removeAttribute(COMPOSER_FLOATS_ATTR)
    }
  }, [isFloating])
  const isPhone = useIsPhone()
  return (
    <OverTimeline isOver={isFloating} boxRef={box} isCard={!isPhone}>
      {children}
    </OverTimeline>
  )
}

/**
 * Keeps its children above the timeline that runs under the footer while
 * the composer floats; no box of its own otherwise.
 *
 * Used by: FloatingComposer, ChatPaneFooter (the upload bar).
 */
export function OverTimeline({
  isOver,
  boxRef,
  isCard = false,
  children
}: {
  isOver: boolean
  /** Stands 16 px (8 px in Compact) from the sides and the bottom (from 769 px). */
  isCard?: boolean
  boxRef?: React.Ref<HTMLDivElement>
  children: ReactNode
}): ReactElement {
  // px, not theme.spacing: the spec reads computed pixels, and spacing is a
  // CSS-variable calc there; 8 and 16 are the theme's 1 and 2 units
  const gap = useDense() ? '8px' : '16px'
  return (
    <Box
      ref={boxRef}
      sx={
        isOver
          ? {
              position: 'relative',
              zIndex: 1,
              // Padding, not margin: offsetHeight (--composer-height) counts it,
              // so the timeline runs down to the page bottom. The box lets
              // pointer events through its strips; its children take them back
              ...(isCard
                ? {
                    padding: `0 ${gap} ${gap} ${gap}`,
                    pointerEvents: 'none',
                    '& > *': { pointerEvents: 'auto' }
                  }
                : {})
            }
          : { display: 'contents' }
      }
    >
      {children}
    </Box>
  )
}
