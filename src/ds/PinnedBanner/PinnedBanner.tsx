// Local design system: the pinned message shown under the header of a
// conversation, as the Flutter Twake Chat: a blue bar, « Pinned message »,
// its text; a click shows it in the timeline, the list icon on the right
// shows them all. Candidate for twake-ui.
import { type ReactElement, type ReactNode } from 'react'

import { Box, ButtonBase } from '@linagora/twake-mui'

import { CAN_HOVER } from '@/ds/hover'

export function PinnedBanner({
  title,
  text,
  onClick,
  action,
  'data-testid': testId
}: {
  /** « Pinned message », « Pinned message 1 of 3 ». */
  title: string
  text: ReactNode
  onClick: () => void
  /** Beside the banner, not inside its button: the list of them all. */
  action?: ReactNode
  'data-testid'?: string
}): ReactElement {
  return (
    <Box
      sx={{
        display: 'flex',
        alignItems: 'center',
        gap: 1,
        pr: 1,
        borderBottom: 1,
        borderColor: 'divider',
        backgroundColor: 'background.paper'
      }}
    >
      <ButtonBase
        onClick={onClick}
        data-testid={testId}
        sx={{
          display: 'flex',
          justifyContent: 'flex-start',
          flex: 1,
          minWidth: 0,
          px: 3,
          py: 0.75,
          gap: 1.5,
          textAlign: 'left',
          [CAN_HOVER]: { '&:hover': { backgroundColor: 'action.hover' } },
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
              color: 'text.primary',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap'
            }}
          >
            {text}
          </Box>
        </Box>
      </ButtonBase>
      {action}
    </Box>
  )
}
