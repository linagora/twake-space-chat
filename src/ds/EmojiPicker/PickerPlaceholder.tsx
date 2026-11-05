import { type ReactElement, type ReactNode } from 'react'

import { Box } from '@linagora/twake-mui'

/**
 * The box of the emoji and GIF pickers: 352 × 552 (D276), inside the window of
 * a short frame. A popover is placed once, when it opens, and follows no change
 * of size: whatever it holds keeps this box, also while its chunk loads.
 */
export const PICKER_SIZE = {
  p: 1,
  width: 352,
  height: 'min(552px, calc(100dvh - 32px))'
}

/** Holds the room of a picker whose chunk is loading, or did not load. */
export function PickerPlaceholder({
  children
}: {
  children?: ReactNode
}): ReactElement {
  return <Box sx={PICKER_SIZE}>{children}</Box>
}
