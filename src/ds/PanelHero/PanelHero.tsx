// Local design system: the head of a side panel, a centred avatar and its
// texts (profile). Its close button is in the header of the pane. Candidate
// for twake-ui.
import { type ReactElement, type ReactNode } from 'react'

import { Box, Typography } from '@linagora/twake-mui'

/**
 * The head of a side panel: the avatar, then its texts centred under it.
 * A word too long for the pane, such as a status of another client with no
 * space in it, breaks anywhere: shown whole, never past the pane (D624).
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
 * (D353); a word with no space breaks anywhere. Badges (`children`) sit
 * beside the heading, out of it: a screen reader names the heading by the
 * name alone, then says each badge once (audit, 2026-11-09).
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
  /** After the name, on its line, out of the heading (badges). */
  children?: ReactNode
}): ReactElement {
  const heading = (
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
        overflowWrap: 'anywhere',
        minWidth: 0
      }}
    >
      {name}
    </Typography>
  )
  if (!children) return heading
  return (
    // On the line of the name, centred with it; the badges wrap under a
    // long one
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
