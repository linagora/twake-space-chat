// Local design system: what a bubble says in place of a message: in italics
// (one that cannot be read, or of a kind not drawn), or upright after an icon
// (a deleted one). Candidate for twake-ui.
import { type ComponentProps, type ReactElement } from 'react'

import { Icon } from '@linagora/twake-icons'
import { Box, Typography } from '@linagora/twake-mui'

/**
 * A secondary text standing for the content of a message.
 *
 * How it works: with an `icon`, one upright line, the icon (decorative, hidden
 * from screen readers) before the words; without, the words in italics, and
 * `help` under them.
 *
 * Used by: `MessageItem` (deleted, unsupported, unreadable messages, a hidden
 * GIF).
 */
export function Notice({
  title,
  help,
  icon,
  testId
}: {
  title: string
  help?: string
  icon?: ComponentProps<typeof Icon>['icon']
  testId: string
}): ReactElement {
  return (
    <Box
      data-testid={testId}
      sx={
        icon
          ? {
              display: 'flex',
              alignItems: 'center',
              gap: 0.75,
              color: 'text.secondary'
            }
          : undefined
      }
    >
      {icon ? (
        <Box component="span" aria-hidden sx={{ display: 'inline-flex' }}>
          <Icon icon={icon} size={14} />
        </Box>
      ) : null}
      <Typography
        variant="body2"
        // In `sx`: MUI 9 ignores a palette path given to the `color` prop
        sx={{
          color: 'text.secondary',
          fontStyle: icon ? undefined : 'italic'
        }}
      >
        {title}
      </Typography>
      {help ? (
        <Typography variant="caption" color="text.secondary">
          {help}
        </Typography>
      ) : null}
    </Box>
  )
}
