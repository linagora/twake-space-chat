import { type ReactElement, type ReactNode } from 'react'

import { Box, Typography } from '@linagora/twake-mui'

import { clampLines } from '../text'

export function PanelHero({
  avatar,
  paddingY,
  children
}: {
  avatar: ReactNode
  paddingY: number
  children: ReactNode
}): ReactElement {
  return (
    <Box
      sx={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: 1,
        px: 2,
        py: paddingY,
        textAlign: 'center',
        overflowWrap: 'anywhere'
      }}
    >
      {avatar}
      {children}
    </Box>
  )
}

export function HeroName({
  name,
  component,
  color,
  children
}: {
  name: string
  component: 'h2' | 'h3' | 'p'
  color?: 'inherit'
  children?: ReactNode
}): ReactElement {
  const heading = (
    <Typography
      variant="h4"
      component={component}
      color={color}
      title={name}
      sx={{ ...clampLines(3), minWidth: 0 }}
    >
      {name}
    </Typography>
  )
  if (!children) return heading
  return (
    <Box
      sx={{
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        justifyContent: 'center',
        maxWidth: '100%'
      }}
    >
      {heading}
      {children}
    </Box>
  )
}
