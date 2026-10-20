// Local design system: the wide primary button at the foot of a pane (« Next »,
// « Create » of the Twake Matrix Figma, node 43881:156148). Candidate for
// twake-ui.
import { type ReactElement } from 'react'

import { Button, type ButtonProps } from '@linagora/twake-mui'

import { Stack } from '../Stack/Stack'

export function PillButton(props: ButtonProps): ReactElement {
  return (
    <Stack padding={2}>
      <Button variant="contained" fullWidth {...props} />
    </Stack>
  )
}
