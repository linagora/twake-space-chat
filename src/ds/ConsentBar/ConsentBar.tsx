// Local design system: a question that waits for an answer at the bottom of
// the screen without hiding it (consent to analytics). Candidate for twake-ui.
import { type ReactElement, type ReactNode } from 'react'

import { Box, Paper, Typography } from '@linagora/twake-mui'

import { arriving } from '../motion'

export function ConsentBar({
  title,
  text,
  actions
}: {
  title: string
  text: string
  /** The answers, as buttons. */
  actions: ReactNode
}): ReactElement {
  return (
    <Paper
      role="region"
      aria-label={title}
      data-testid="consent-bar"
      elevation={6}
      sx={{
        // Comes up from the edge it sits on
        ...arriving('translateY(100%)', 300),
        position: 'fixed',
        insetInline: 16,
        bottom: 16,
        zIndex: 'modal',
        maxWidth: 640,
        mx: 'auto',
        p: 2,
        borderRadius: 3,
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
    </Paper>
  )
}
