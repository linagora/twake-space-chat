// Local design system: the avatar of a name, a picture or its initials.
import { type ReactElement } from 'react'

import { Avatar, Box, nameToColor } from '@linagora/twake-mui'

import { getInitials } from './initials'

export function NameAvatar({
  name,
  size,
  src,
  inButton = false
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
}): ReactElement {
  const initials = getInitials(name)
  return (
    <Avatar
      size={size}
      color={nameToColor(name)}
      src={src}
      alt=""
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
