// Local design system: the head of a side panel, a centred avatar and its
// texts (profile). Its close button is in the header of the pane. Candidate
// for twake-ui.
import { type ReactElement, type ReactNode } from 'react'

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
