// Local design system: the head of a side panel, a centred avatar and its
// texts (profile). Its close button is in the header of the pane. Candidate
// for twake-ui.
import { type ReactElement, type ReactNode } from 'react'

import { Box, Typography } from '@linagora/twake-mui'

/**
 * The head of a side panel: the avatar, then its texts centred under it.
 * A word too long for the pane, such as a status of another client with no
 * space in it, breaks anywhere: shown whole, never past the pane (Dxxx).
 *
 * Used by: ProfilePanel, InfoPanel, ProfileSettings.
 */
export function PanelHero({
  avatar,
  paddingY,
  children
}: {
  avatar: ReactNode
  /** Space above and below the avatar and the texts. */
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
        // Inherited by every text of the hero
        overflowWrap: 'anywhere'
      }}
    >
      {avatar}
      {children}
    </Box>
  )
}

/**
 * The name under the avatar or on the picture: three lines at most, cut by
 * an ellipsis, whole on hover. A name from another client can be a paragraph
 * (D353); a word with no space breaks anywhere.
 */
export function HeroName({
  name,
  component,
  color,
  children
}: {
  name: string
  component: 'h2' | 'h3' | 'p'
  color?: 'inherit'
  /** After the name, on its line (badges). */
  children?: ReactNode
}): ReactElement {
  return (
    <Typography
      variant="h4"
      component={component}
      color={color}
      title={name}
      sx={{
        display: '-webkit-box',
        WebkitLineClamp: 3,
        WebkitBoxOrient: 'vertical',
        overflow: 'hidden',
        overflowWrap: 'anywhere'
      }}
    >
      {name}
      {children}
    </Typography>
  )
}
