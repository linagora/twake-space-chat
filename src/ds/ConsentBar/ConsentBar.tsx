import { type ReactElement, type ReactNode, useEffect, useRef } from 'react'

import { Box, Paper, Typography } from '@linagora/twake-mui'

import { arriving } from '../motion'

export function ConsentBar({
  title,
  text,
  actions
}: {
  title: string
  text: string
  actions: ReactNode
}): ReactElement {
  const node = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const element = node.current
    if (!element) return
    const root = document.documentElement
    const measure = (): void => {
      root.style.setProperty(
        '--consent-bar-space',
        `${String(element.offsetHeight)}px`
      )
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => {
      observer.disconnect()
      root.style.removeProperty('--consent-bar-space')
    }
  }, [])
  return (
    <Paper
      ref={node}
      role="region"
      aria-label={title}
      data-testid="consent-bar"
      elevation={6}
      sx={{
        ...arriving('translateY(100%)', 300),
        position: 'fixed',
        insetInline: 0,
        bottom: 0,
        zIndex: 'modal',
        px: 2,
        pt: 2,
        pb: 'calc(16px + env(safe-area-inset-bottom, 0px))',
        borderRadius: 0
      }}
    >
      <Box
        sx={{
          maxWidth: 960,
          mx: 'auto',
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          gap: 2
        }}
      >
        <Box sx={{ flex: '1 1 280px', minWidth: 0 }}>
          <Typography variant="subtitle1" component="h2">
            {title}
          </Typography>
          <Typography variant="body2" color="text.secondary">
            {text}
          </Typography>
        </Box>
        <Box sx={{ display: 'flex', gap: 1 }}>{actions}</Box>
      </Box>
    </Paper>
  )
}
