// Local design system: the line under a list that is still filling, said
// politely to a screen reader: a spinner and its text. Candidate for twake-ui.
import { type ReactElement, useEffect, useRef } from 'react'

import { Box, CircularProgress, Typography } from '@linagora/twake-mui'

export function ListFooter({
  text,
  onVisible,
  'data-testid': testId
}: {
  text: string
  /** Called when the line comes into view: a list too short to scroll. */
  onVisible?: () => void
  'data-testid'?: string
}): ReactElement {
  const box = useRef<HTMLDivElement>(null)
  const latest = useRef(onVisible)
  latest.current = onVisible
  useEffect(() => {
    const el = box.current
    if (!el || typeof IntersectionObserver === 'undefined') return
    const observer = new IntersectionObserver(([entry]) => {
      if (entry?.isIntersecting) latest.current?.()
    })
    observer.observe(el)
    return () => {
      observer.disconnect()
    }
  }, [])
  return (
    <Box
      ref={box}
      role="status"
      aria-live="polite"
      data-testid={testId}
      sx={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 1,
        p: 2
      }}
    >
      <CircularProgress size={16} aria-hidden />
      <Typography variant="body2" color="text.secondary">
        {text}
      </Typography>
    </Box>
  )
}
