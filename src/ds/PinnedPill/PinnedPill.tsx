// Local design system: the pinned message in the line of a room header, as a
// pill: pin icon, one line of text, the « 1/5 » counter. Candidate for twake-ui.
import {
  type ReactElement,
  type ReactNode,
  type WheelEventHandler
} from 'react'

import { Icon, Pin } from '@linagora/twake-icons'
import { Box, ButtonBase } from '@linagora/twake-mui'

import { CAN_HOVER } from '@/ds/hover'
import { tabularNums } from '@/ds/text'

/** The radius of the pill, as longhands (see ActionPill). */
const ROUND = {
  borderTopLeftRadius: '18px',
  borderTopRightRadius: '18px',
  borderBottomLeftRadius: '18px',
  borderBottomRightRadius: '18px'
} as const

/**
 * The pill of the pinned message of a room: a button that is as wide as its
 * content, up to 320 px, the text cut with an ellipsis.
 *
 * How it works: the paper of the theme a little translucent, with a thin
 * border and a shadow, as the group of actions beside it, so that it reads
 * over messages that scroll under the header. `label` is the accessible
 * name in plain words (the counter would be read as a date).
 *
 * Used by: PinnedChip.
 */
export function PinnedPill({
  label,
  text,
  counter,
  onClick,
  onWheel,
  'data-testid': testId
}: {
  label: string
  text: ReactNode
  counter?: string | undefined
  onClick?: (() => void) | undefined
  onWheel?: WheelEventHandler<HTMLElement> | undefined
  'data-testid'?: string
}): ReactElement {
  return (
    <ButtonBase
      data-testid={testId}
      aria-label={label}
      onClick={onClick}
      onWheel={onWheel}
      sx={theme => ({
        minWidth: 0,
        maxWidth: 320,
        overflow: 'hidden',
        whiteSpace: 'nowrap',
        // The icon and the counter keep their size: the text gives way
        '& > svg': { flexShrink: 0 },
        flexShrink: 1,
        gap: 0.75,
        px: 1.5,
        height: 36,
        ...ROUND,
        typography: 'body2',
        backgroundColor: theme.alpha(theme.vars.palette.background.paper, 0.85),
        border: 1,
        borderColor: 'divider',
        boxShadow: 1,
        [CAN_HOVER]: { '&:hover': { backgroundColor: 'action.hover' } },
        '&.Mui-focusVisible': { outline: 2, outlineColor: 'primary.main' }
      })}
    >
      <Icon icon={Pin} size={16} />
      <Box
        component="span"
        sx={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' }}
      >
        {text}
      </Box>
      {counter ? (
        <Box
          component="span"
          sx={{ flexShrink: 0, color: 'text.secondary', ...tabularNums }}
        >
          {counter}
        </Box>
      ) : null}
    </ButtonBase>
  )
}
