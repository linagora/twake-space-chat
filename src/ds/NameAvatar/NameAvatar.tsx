import { type ReactElement } from 'react'

import { Avatar, Box, nameToColor, useTheme } from '@linagora/twake-mui'

import { Ghost } from '../icons'
import { getInitials } from './initials'

export function NameAvatar({
  name,
  size,
  src,
  inButton = false,
  ghost = false,
  initials = getInitials(name),
  radius
}: {
  name: string
  size: number
  src?: string
  inButton?: boolean
  ghost?: boolean
  initials?: string
  radius?: number
}): ReactElement {
  if (ghost) return <GhostAvatar size={size} />
  return (
    <Avatar
      size={size}
      color={nameToColor(name)}
      src={src}
      alt=""
      {...(radius !== undefined && {
        sx: { borderRadius: `${String(radius)}px` }
      })}
      slotProps={{ img: { loading: 'lazy', decoding: 'async' } }}
    >
      {inButton ? (
        <Box
          component="span"
          sx={{ '&::before': { content: JSON.stringify(initials) } }}
        />
      ) : (
        <span aria-hidden>{initials}</span>
      )}
    </Avatar>
  )
}

function GhostAvatar({ size }: { size: number }): ReactElement {
  const theme = useTheme()
  const palette = theme.vars.palette
  return (
    <Avatar
      size={size}
      alt=""
      data-testid="ghost-avatar"
      sx={{ bgcolor: palette.action.hover, color: palette.text.secondary }}
    >
      <Ghost
        aria-hidden
        width={Math.round(size * 0.6)}
        height={Math.round(size * 0.6)}
        fill="currentColor"
      />
    </Avatar>
  )
}
