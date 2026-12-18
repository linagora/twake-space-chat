import { type ReactElement, type ReactNode } from 'react'

import { Box, Typography } from '@linagora/twake-mui'

import { useDense } from '@/ds/Density/Density'

export function useSettingsGap(): number {
  return useDense() ? 1 : 2
}

export function SettingsSection({
  title,
  id,
  children,
  'data-testid': testId
}: {
  title: string
  id?: string
  children: ReactNode
  'data-testid'?: string
}): ReactElement {
  const isDense = useDense()
  const space = useSettingsGap()
  return (
    <Box
      data-testid={testId}
      sx={theme => ({
        display: 'flex',
        flexDirection: 'column',
        gap: isDense ? 0.5 : 1,
        '* + &': {
          borderTop: `1px solid ${theme.vars.palette.divider}`,
          pt: space
        }
      })}
    >
      <Typography
        variant="subtitle1"
        component="h2"
        id={id}
        sx={{ fontWeight: 600 }}
      >
        {title}
      </Typography>
      {children}
    </Box>
  )
}

export function SettingHelper({
  children,
  ...rest
}: {
  children: ReactNode
  role?: 'status'
  'data-testid'?: string
}): ReactElement {
  return (
    <Typography variant="caption" color="text.secondary" {...rest}>
      {children}
    </Typography>
  )
}
