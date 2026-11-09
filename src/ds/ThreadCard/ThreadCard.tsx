// Local design system: the card of a thread under its root message, as in
// Discord (DECISION.md D3). No title: the root message sits just above.
// Candidate for twake-ui.
import { type ReactElement } from 'react'

import { Box, ButtonBase, Typography, useTheme } from '@linagora/twake-mui'

import { CAN_HOVER } from '@/ds/hover'

import { ResolvedMark } from '../ResolvedMark/ResolvedMark'
import { EASE_OUT } from '../motion'
import { oneLine } from '../text'
import { visuallyHidden } from '../visuallyHidden'

export interface ThreadCardProps {
  /** « 3 messages ». */
  countLabel: string
  lastAuthor: string | null
  lastText: string | null
  /** « 2 min ago ». */
  lastWhen: string | null
  isUnread: boolean
  /** « 2 unread messages »: said, and drawn as a dot (not by colour alone). */
  unreadLabel?: string
  /** Said and drawn as a check when the thread is resolved. */
  resolvedLabel?: string
  onClick: () => void
  'data-testid'?: string
}

export function ThreadCard({
  countLabel,
  lastAuthor,
  lastText,
  lastWhen,
  isUnread,
  unreadLabel,
  resolvedLabel,
  onClick,
  'data-testid': testId
}: ThreadCardProps): ReactElement {
  const theme = useTheme()
  // CSS variables: the colours follow the light or dark scheme
  const palette = theme.vars.palette
  return (
    <ButtonBase
      data-testid={testId}
      onClick={onClick}
      sx={{
        display: 'block',
        width: '100%',
        textAlign: 'left',
        mt: 1,
        mb: 0.5,
        px: 1.5,
        py: 1,
        borderRadius: 2,
        border: 1,
        borderLeft: 3,
        borderColor: palette.divider,
        borderLeftColor: isUnread
          ? palette.primary.main
          : palette.text.disabled,
        backgroundColor: palette.background.paper,
        // Hovered tens of times a day: a quick change of colour (D633)
        transition: `background-color 150ms ${EASE_OUT}`,
        [CAN_HOVER]: { '&:hover': { backgroundColor: palette.action.hover } },
        '&.Mui-focusVisible': {
          outline: `2px solid ${palette.primary.main}`,
          outlineOffset: 2
        }
      }}
    >
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
        {isUnread ? (
          // A shape beside the colour of the border (WCAG 1.4.1)
          <Box
            component="span"
            aria-hidden
            sx={{
              flexShrink: 0,
              width: 8,
              height: 8,
              borderRadius: '50%',
              backgroundColor: palette.primary.main
            }}
          />
        ) : null}
        {resolvedLabel ? <ResolvedMark label={resolvedLabel} /> : null}
        <Typography
          variant="caption"
          color="primary"
          component="div"
          sx={{ fontWeight: 600 }}
        >
          {countLabel} ›
        </Typography>
      </Box>
      {isUnread && unreadLabel ? (
        <Box component="span" sx={visuallyHidden}>
          {unreadLabel}
        </Box>
      ) : null}
      {lastAuthor && lastText ? (
        <Box>
          {/* A long author takes 40 % at most: the reply and its time stay
              in view, each cut by its own ellipsis */}
          <Typography
            variant="caption"
            color="text.secondary"
            component="div"
            sx={{ mt: 0.25, display: 'flex', minWidth: 0 }}
          >
            <Box
              component="span"
              dir="auto"
              sx={{
                fontWeight: 600,
                maxWidth: '40%',
                flexShrink: 0,
                ...oneLine
              }}
            >
              {lastAuthor}
            </Box>
            <Box component="span" sx={{ flex: 1, minWidth: 0, ...oneLine }}>
              : {lastText}
            </Box>
            {lastWhen ? (
              // `pre`: the space before « · » starts the item, kept
              <Box component="span" sx={{ flexShrink: 0, whiteSpace: 'pre' }}>
                {` · ${lastWhen}`}
              </Box>
            ) : null}
          </Typography>
        </Box>
      ) : null}
    </ButtonBase>
  )
}
