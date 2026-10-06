// Local design system: what it holds arrives instead of popping in (see
// `motion.ts`): once, when it is drawn. Give it a new `key` to play it again
// for a new content. Candidate for twake-ui.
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
  /** Where it comes from, as a CSS transform (« translateY(-100%) »). */
  from: string
  ms: number
  ease?: string
  /** Around an icon or a word, inside a line. */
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
