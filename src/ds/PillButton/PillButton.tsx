// Local design system: the primary button at the foot of a pane (« Next »,
// « Create » of the Twake Matrix Figma, node 43881:156148), at its own width
// on the right, never across the whole pane (Bob, 2026-10-23). With `cancel`,
// the secondary button sits right before it, same size (Swann, 2026-10-27).
// Candidate for twake-ui.
import { type ReactElement } from 'react'

import { Button, type ButtonProps } from '@linagora/twake-mui'

import { Stack } from '../Stack/Stack'

export function PillButton({
  cancel,
  ...props
}: ButtonProps & {
  cancel?: ButtonProps & { 'data-testid'?: string }
}): ReactElement {
  return (
    <Stack padding={2} direction="row" gap={1} justify="end">
      {cancel ? (
        <Button variant="outlined" {...cancel} sx={{ minWidth: 160 }} />
      ) : null}
      <Button variant="contained" {...props} sx={{ minWidth: 160 }} />
    </Stack>
  )
}
