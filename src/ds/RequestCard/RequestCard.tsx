// Local design system: a request shown in the conversation, below its
// messages (an assistant asked into the room), with its explanation and the
// answers when the reader has one to give. Candidate for twake-ui.
import { type ReactElement, type ReactNode } from 'react'

import { Box, Typography } from '@linagora/twake-mui'

export function RequestCard({
  icon,
  title,
  help,
  actions,
  testId
}: {
  icon: ReactNode
  title: string
  help: string
  /** The answers of the reader, none when they wait for others. */
  actions?: ReactNode
  testId: string
}): ReactElement {
  return (
    <Box
      component="section"
      aria-label={title}
      data-testid={testId}
      sx={{
        alignSelf: 'center',
        width: '100%',
        maxWidth: 480,
        my: 1,
        p: 2,
        display: 'flex',
        gap: 1.5,
        borderRadius: 2,
        border: 1,
        borderColor: 'divider',
        bgcolor: theme => theme.vars.palette.background.paper
      }}
    >
      <Box sx={{ color: 'text.secondary', flexShrink: 0, pt: 0.25 }}>
        {icon}
      </Box>
      <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.5 }}>
        <Typography variant="body2" sx={{ fontWeight: 600 }}>
          {title}
        </Typography>
        <Typography variant="caption" color="text.secondary">
          {help}
        </Typography>
        {actions ? (
          <Box
            role="group"
            aria-label={title}
            sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, mt: 1 }}
          >
            {actions}
          </Box>
        ) : null}
      </Box>
    </Box>
  )
}
