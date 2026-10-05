// Local design system: the card of a thread under its root message, as in
// Discord (DECISION.md D3). Candidate for twake-ui.
import { type ReactElement } from 'react'

import { Box, ButtonBase, Typography, useTheme } from '@linagora/twake-mui'

export interface ThreadCardProps {
  title: string
  /** « 3 messages ». */
  countLabel: string
  lastAuthor: string | null
  lastText: string | null
  /** « 2 min ago ». */
  lastWhen: string | null
  isUnread: boolean
  onClick: () => void
  'data-testid'?: string
}

export function ThreadCard({
  title,
  countLabel,
  lastAuthor,
  lastText,
  lastWhen,
  isUnread,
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
        p: 1,
        borderRadius: 2,
        borderLeft: 3,
        borderColor: isUnread ? palette.primary.main : palette.divider,
        backgroundColor: palette.background.paper
      }}
    >
      <Typography
        variant="body2"
        component="div"
        noWrap
        sx={{ fontWeight: 600 }}
      >
        {title}
      </Typography>
      <Typography variant="caption" color="primary" component="div">
        {countLabel} ›
      </Typography>
      {lastAuthor && lastText ? (
        <Box>
          <Typography
            variant="caption"
            color="text.secondary"
            component="div"
            noWrap
          >
            {lastAuthor}: {lastText}
            {lastWhen ? ` · ${lastWhen}` : ''}
          </Typography>
        </Box>
      ) : null}
    </ButtonBase>
  )
}
