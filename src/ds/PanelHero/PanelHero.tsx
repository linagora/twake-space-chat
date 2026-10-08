// Local design system: the head of a side panel, a close button above a
// centred avatar and its texts (info panel, profile). Candidate for twake-ui.
import { type ReactElement, type ReactNode } from 'react'

import { Cross, Icon } from '@linagora/twake-icons'

import { IconAction } from '../IconAction/IconAction'
import { Stack } from '../Stack/Stack'

export function PanelHero({
  closeLabel,
  onClose,
  avatar,
  paddingY,
  children
}: {
  closeLabel: string
  onClose: () => void
  avatar: ReactNode
  /** Space above and below the avatar and the texts. */
  paddingY: number
  children: ReactNode
}): ReactElement {
  return (
    <>
      <Stack direction="row" justify="end" paddingX={1} paddingY={1}>
        <IconAction label={closeLabel} onClick={onClose}>
          <Icon icon={Cross} />
        </IconAction>
      </Stack>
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
    </>
  )
}
