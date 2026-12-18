import { type ComponentProps, type ReactElement } from 'react'

import { Icon } from '@linagora/twake-icons'
import { Box, Typography } from '@linagora/twake-mui'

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
