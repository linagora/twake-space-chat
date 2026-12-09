import {
  useLayoutEffect,
  useRef,
  type ReactElement,
  type ReactNode
} from 'react'

import { Box } from '@linagora/twake-mui'

import { useIsPhone } from './rowButton'
import { type ComposerLayout } from './types'
import { COMPOSER_FLOATS_ATTR, COMPOSER_HEIGHT_VAR } from '../Timeline/Timeline'

/**
 * Does the composer float over the conversation? On a phone, in the `new`
 * layout (as the designer draws it); never elsewhere.
 *
 * Used by: ChatPaneFooter.
 */
export function useIsFloating(layout: ComposerLayout): boolean {
  const isPhone = useIsPhone()
  return isPhone && layout === 'new'
}

/**
 * On a phone the conversation scrolls behind the composer: this box keeps the
 * composer above the timeline and tells the timeline how tall it is.
 *
 * How it works: a ResizeObserver (not a scroll or render loop) writes the
 * height in a CSS variable of the parent, which the timeline, its sibling,
 * reads for the room it keeps under its last message and for its fade. The
 * variable is set only while `isFloating`, so a computer is untouched.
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
  return (
    <OverTimeline isOver={isFloating} boxRef={box}>
      {children}
    </OverTimeline>
  )
}

/**
 * Keeps its children above the timeline that runs under the footer on a
 * phone; no box of its own elsewhere.
 *
 * Used by: FloatingComposer, ChatPaneFooter (the upload bar).
 */
export function OverTimeline({
  isOver,
  boxRef,
  children
}: {
  isOver: boolean
  boxRef?: React.Ref<HTMLDivElement>
  children: ReactNode
}): ReactElement {
  return (
    <Box
      ref={boxRef}
      sx={
        isOver ? { position: 'relative', zIndex: 1 } : { display: 'contents' }
      }
    >
      {children}
    </Box>
  )
}
