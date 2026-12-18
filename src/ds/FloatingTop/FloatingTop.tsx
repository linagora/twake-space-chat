import { useEffect, useRef, type ReactElement, type ReactNode } from 'react'

import { Box } from '@linagora/twake-mui'

export function FloatingTop({
  onHeight,
  children
}: {
  onHeight: (height: number) => void
  children: ReactNode
}): ReactElement {
  const content = useRef<HTMLDivElement>(null)
  const told = useRef(onHeight)
  told.current = onHeight
  useEffect(() => {
    const element = content.current
    if (!element) return
    const observer = new ResizeObserver(() => {
      if (element.offsetHeight > 0) told.current(element.offsetHeight)
    })
    observer.observe(element)
    return () => {
      observer.disconnect()
    }
  }, [])
  return (
    <Box sx={{ height: 0, position: 'relative', zIndex: 1 }}>
      <Box
        ref={content}
        data-testid="floating-top"
        sx={{ position: 'absolute', top: 0, left: 0, right: 0 }}
      >
        {children}
      </Box>
    </Box>
  )
}

export function FloatingBars({
  children
}: {
  children: ReactNode
}): ReactElement {
  return (
    <Box
      data-testid="floating-bars"
      sx={{ bgcolor: 'background.paper', '&:empty': { display: 'none' } }}
    >
      {children}
    </Box>
  )
}
