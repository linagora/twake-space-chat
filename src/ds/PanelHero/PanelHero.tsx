// Local design system: the head of a side panel, a centred avatar and its
// texts (profile). Its close button is in the header of the pane. Candidate
// for twake-ui.
import { type ReactElement, type ReactNode } from 'react'

import { Typography } from '@linagora/twake-mui'

import { Stack } from '../Stack/Stack'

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
    <Stack
      align="center"
      gap={1}
      paddingX={2}
      paddingY={paddingY}
      textAlign="center"
    >
      {avatar}
      {children}
    </Stack>
  )
}

/**
 * The name under the avatar or on the picture: three lines at most, cut by
 * an ellipsis, whole on hover. A name from another client can be a paragraph
 * (Dxxx); a word with no space breaks anywhere.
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
