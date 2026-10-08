// Local design system: a progress indicator centred in the space it takes
// (a list or a panel that loads). Candidate for twake-ui.
import { type ReactElement } from 'react'

import { CircularProgress } from '@linagora/twake-mui'

import { Stack } from '../Stack/Stack'

export function Loading({
  label,
  padding = 3
}: {
  /** What a screen reader says (« Loading »). */
  label: string
  /** Theme spacing units around the indicator. */
  padding?: number
}): ReactElement {
  return (
    <Stack align="center" padding={padding}>
      <CircularProgress aria-label={label} />
    </Stack>
  )
}
