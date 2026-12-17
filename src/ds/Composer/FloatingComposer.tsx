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

export function useIsFloating(_layout: ComposerLayout): boolean {
  return true
}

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

export function OverTimeline({
  isOver,
  boxRef,
  isCard = false,
  children
}: {
  isOver: boolean
  isCard?: boolean
  boxRef?: React.Ref<HTMLDivElement>
  children: ReactNode
}): ReactElement {
  const gap = useDense() ? '8px' : '16px'
  return (
    <Box
      ref={boxRef}
      sx={
        isOver
          ? {
              position: 'relative',
              zIndex: 1,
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
