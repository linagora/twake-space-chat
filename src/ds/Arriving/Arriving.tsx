import { type ReactElement, type ReactNode } from 'react'

import { Box } from '@linagora/twake-mui'

import { arriving, EASE_OUT } from '../motion'

export function Arriving({
  from,
  ms,
  ease = EASE_OUT,
  isInline = false,
  children,
  'data-testid': testId
}: {
  from: string
  ms: number
  ease?: string
  isInline?: boolean
  children: ReactNode
  'data-testid'?: string
}): ReactElement {
  return (
    <Box
      component={isInline ? 'span' : 'div'}
      data-testid={testId}
      sx={{
        display: isInline ? 'inline-flex' : 'block',
        ...arriving(from, ms, ease)
      }}
    >
      {children}
    </Box>
  )
}
