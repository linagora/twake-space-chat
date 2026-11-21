// Local design system: blocks side by side in one row, all the same width,
// stacked where the row is narrow.
import { type ReactElement, type ReactNode } from 'react'

import { Box } from '@linagora/twake-mui'

/** Under this width of the row, in px, the blocks are stacked. */
const STACKED_UNDER = 600

/**
 * One row of blocks of equal widths, whatever their number; a long native
 * select in a block is cut with an ellipsis rather than widening it. The row
 * is stacked by its own width (a CSS container query on the outer box, since
 * a container cannot query itself), not by the width of the window: a dialog
 * is narrow on a phone and wide on a desktop, inside a frame too.
 * Used by: PreCallPickers (the device pickers of the screen before a call).
 */
export function EqualColumns({
  children
}: {
  children: ReactNode
}): ReactElement {
  return (
    <Box sx={{ containerType: 'inline-size' }}>
      <Box
        sx={{
          display: 'grid',
          gap: 1.5,
          gridAutoFlow: 'column',
          // minmax(0, …): a block shrinks under the width of its content
          gridAutoColumns: 'minmax(0, 1fr)',
          '& select': { textOverflow: 'ellipsis' },
          [`@container (max-width: ${String(STACKED_UNDER)}px)`]: {
            gridAutoFlow: 'row'
          }
        }}
      >
        {children}
      </Box>
    </Box>
  )
}
