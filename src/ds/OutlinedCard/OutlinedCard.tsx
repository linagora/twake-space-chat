import { type ElementType, type ReactElement, type ReactNode } from 'react'

import { Paper } from '@linagora/twake-mui'

/**
 * A card with an outline from the theme: its content on one line, spread
 * apart, wrapping below on a narrow width.
 *
 * Used by: BotRow.
 */
export function OutlinedCard({
  component = 'div',
  children,
  'data-testid': testId
}: {
  component?: ElementType
  children: ReactNode
  'data-testid'?: string
}): ReactElement {
  return (
    <Paper
      component={component}
      variant="outlined"
      data-testid={testId}
      sx={{
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 1.5,
        p: 2
      }}
    >
      {children}
    </Paper>
  )
}
