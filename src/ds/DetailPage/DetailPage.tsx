import {
  useLayoutEffect,
  useRef,
  type ReactElement,
  type ReactNode
} from 'react'

import { Box } from '@linagora/twake-mui'

import { FloatingWindowsGap } from '../FloatingWindow/FloatingWindowsGap'
import { scrollerOf } from '../scrollerOf'

export function DetailPage({
  header,
  children,
  isInScroller = false,
  'data-testid': testId
}: {
  header: ReactNode
  children: ReactNode
  isInScroller?: boolean
  'data-testid'?: string
}): ReactElement {
  return (
    <Box
      data-testid={testId}
      sx={{
        ...(isInScroller
          ? { flex: '1 0 auto', minHeight: 'calc(100% - 16px)' }
          : { flex: 1, minHeight: 0 }),
        display: 'flex',
        flexDirection: 'column'
      }}
    >
      {isInScroller ? (
        <Box
          sx={{
            position: 'sticky',
            top: 0,
            zIndex: 2,
            backgroundColor: 'background.paper'
          }}
        >
          {header}
        </Box>
      ) : (
        header
      )}
      <Box
        sx={
          isInScroller
            ? { flex: 1, display: 'flex', flexDirection: 'column' }
            : { flex: 1, minHeight: 0, overflowY: 'auto', position: 'relative' }
        }
      >
        {children}
        {isInScroller ? null : <FloatingWindowsGap />}
      </Box>
    </Box>
  )
}

export function KeptPage({
  isHidden,
  children
}: {
  isHidden: boolean
  children: ReactNode
}): ReactElement {
  const root = useRef<HTMLElement>(null)
  const place = useRef(0)
  useLayoutEffect(() => {
    const scroller = scrollerOf(root.current)
    if (!scroller) return
    if (isHidden) {
      scroller.scrollTop = 0
      return
    }
    scroller.scrollTop = place.current
    const remember = (): void => {
      place.current = scroller.scrollTop
    }
    scroller.addEventListener('scroll', remember, { passive: true })
    return () => {
      scroller.removeEventListener('scroll', remember)
    }
  }, [isHidden])
  return (
    <Box ref={root} sx={{ display: isHidden ? 'none' : 'contents' }}>
      {children}
    </Box>
  )
}

export function DetailHero({
  children
}: {
  children: ReactNode
}): ReactElement {
  return (
    <Box
      data-testid="detail-hero"
      sx={{
        display: 'flex',
        flexDirection: 'column',
        gap: 2,
        pt: 3,
        pb: 2,
        backgroundColor: 'background.default',
        'html[data-embedded] &': { backgroundColor: 'background.paper' }
      }}
    >
      {children}
    </Box>
  )
}

export function DetailSurface({
  children,
  'data-testid': testId
}: {
  children: ReactNode
  'data-testid'?: string
}): ReactElement {
  return (
    <Box
      data-testid={testId}
      sx={{
        flexGrow: 1,
        display: 'flex',
        flexDirection: 'column',
        backgroundColor: 'background.paper',
        '& > [role="tabpanel"]': { flex: 1 }
      }}
    >
      {children}
    </Box>
  )
}
