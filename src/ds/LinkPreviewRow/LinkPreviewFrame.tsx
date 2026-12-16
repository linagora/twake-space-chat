import { type ReactElement, type ReactNode } from 'react'

import { Box } from '@linagora/twake-mui'

/**
 * The one frame under a message that links several pages: a card and rows
 * stacked inside it, a divider between each. The frame owns the border so
 * that the card and the rows draw none of their own.
 *
 * Used by: LinkPreviews.
 */
export function LinkPreviewFrame({
  children
}: {
  children: ReactNode
}): ReactElement {
  return (
    <Box
      data-testid="link-preview-frame"
      sx={theme => ({
        width: 320,
        maxWidth: '100%',
        mt: 1,
        overflow: 'hidden',
        borderRadius: '12px',
        border: 1,
        borderColor: 'divider',
        backgroundColor: theme.vars.palette.background.paper,
        '& > * + *': { borderTop: 1, borderColor: 'divider' }
      })}
    >
      {children}
    </Box>
  )
}
