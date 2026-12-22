import { type ReactElement, type ReactNode } from 'react'

import { Box, Fab, Tooltip } from '@linagora/twake-mui'

export function CornerBadge({
  children,
  icon,
  label,
  onClick,
  'data-testid': testId
}: {
  children: ReactNode
  icon: ReactNode
  label: string
  onClick: () => void
  'data-testid'?: string
}): ReactElement {
  return (
    <Box
      sx={{
        position: 'relative',
        display: 'inline-flex',
        isolation: 'isolate'
      }}
    >
      {children}
      <Box sx={{ position: 'absolute', right: -8, bottom: -8 }}>
        <Tooltip title={label} describeChild>
          <Fab
            size="small"
            color="primary"
            aria-label={label}
            data-testid={testId}
            onClick={onClick}
          >
            {icon}
          </Fab>
        </Tooltip>
      </Box>
    </Box>
  )
}
