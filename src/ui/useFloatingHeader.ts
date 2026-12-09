import { useState } from 'react'

import { PANE_HEADER_HEIGHT } from '@/ds/PaneHeader/PaneHeader'

/**
 * Whether the header of the room floats over its list, and how tall it is
 * with the bars under it.
 *
 * How it works: it floats in a room, outside Twake Space's frame and outside
 * a call (a call has its own stage under the bars). `height` starts at that
 * of a header, then follows what `ChatPaneTop` measures (`setHeight`), so the
 * list starts below it with no jump. Used by: ChatPane.
 */
export function useFloatingHeader(
  isFramed: boolean,
  isInCall: boolean
): { isFloating: boolean; height: number; setHeight: (px: number) => void } {
  const [height, setHeight] = useState<number>(PANE_HEADER_HEIGHT.comfortable)
  return { isFloating: !isFramed && !isInCall, height, setHeight }
}
