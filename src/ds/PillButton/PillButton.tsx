// Local design system: the primary button at the foot of a pane (« Next »,
// « Create » of the Twake Matrix Figma, node 43881:156148), at its own width
// on the right, never across the whole pane (Bob, 2026-10-23). Candidate for
// twake-ui.
import { type ReactElement } from 'react'

import { Button, type ButtonProps } from '@linagora/twake-mui'

import { Stack } from '../Stack/Stack'

export function PillButton(props: ButtonProps): ReactElement {
  return (
    <Stack padding={2} align="end">
      <Button variant="contained" {...props} sx={{ minWidth: 160 }} />
    </Stack>
  )
}
