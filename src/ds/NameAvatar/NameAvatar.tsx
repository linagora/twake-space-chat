// Local design system: the avatar of a name, a picture or its initials.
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
  /**
   * Inside a button named otherwise: the initials are drawn by CSS, not a
   * visible text the name of the button would have to hold (axe
   * label-content-name-mismatch).
   */
  inButton?: boolean
  /** The person of a deactivated account: a ghost, no picture, no initials. */
  ghost?: boolean
  /** What it shows in place of the initials of the name (« # »). */
  initials?: string
  /** A rounded square of this radius in px, instead of a disc. */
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
        // Letters are decoration: the name is on the control around
        <span aria-hidden>{initials}</span>
      )}
    </Avatar>
  )
}

/** Neutral grey disc with a ghost; colours come from the theme (dark scheme too). */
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
