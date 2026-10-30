// Local design system: the line under a list that is still filling, said
// politely to a screen reader: a spinner and its text while it loads, a
// button once it waits for the reader. Candidate for twake-ui.
import { type ReactElement } from 'react'

import { Box, Button, CircularProgress, Typography } from '@linagora/twake-mui'

export function ListFooter({
  text,
  action,
  'data-testid': testId
}: {
  text: string
  /** Instead of the spinner: a press loads more. */
  action?: { label: string; onClick: () => void }
  'data-testid'?: string
}): ReactElement {
  return (
    <Box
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
      {action ? (
        <Button size="small" onClick={action.onClick}>
          {action.label}
        </Button>
      ) : (
        <>
          <CircularProgress size={16} aria-hidden />
          <Typography variant="body2" color="text.secondary">
            {text}
          </Typography>
        </>
      )}
    </Box>
  )
}
