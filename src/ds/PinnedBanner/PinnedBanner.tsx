// Local design system: the pinned message shown under the header of a
// conversation, one line, as in Telegram. A click shows it in the timeline.
// Candidate for twake-ui.
import { type ReactElement } from 'react'

import { Box, ButtonBase } from '@linagora/twake-mui'

export function PinnedBanner({
  title,
  text,
  onClick,
  'data-testid': testId
}: {
  /** « Pinned message 1 of 3 ». */
  title: string
  text: string
  onClick: () => void
  'data-testid'?: string
}): ReactElement {
  return (
    <ButtonBase
      onClick={onClick}
      data-testid={testId}
      sx={{
        display: 'flex',
        justifyContent: 'flex-start',
        width: '100%',
        px: 3,
        py: 0.75,
        gap: 1.5,
        textAlign: 'left',
        borderBottom: 1,
        borderColor: 'divider',
        backgroundColor: 'background.paper',
        '&:hover': { backgroundColor: 'action.hover' },
        '&.Mui-focusVisible': { outline: 2, outlineColor: 'primary.main' }
      }}
    >
      <Box
        aria-hidden
        sx={{ width: 3, alignSelf: 'stretch', bgcolor: 'primary.main' }}
      />
      <Box sx={{ minWidth: 0, typography: 'body2' }}>
        <Box sx={{ fontWeight: 500, color: 'primary.main' }}>{title}</Box>
        <Box
          sx={{
            color: 'text.secondary',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap'
          }}
        >
          {text}
        </Box>
      </Box>
    </ButtonBase>
  )
}
