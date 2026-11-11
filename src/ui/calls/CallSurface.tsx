import { type ReactElement } from 'react'

import { CallView } from '../lazyPanels'
import { CallFrameSlot } from './CallFrameSlot'
import { useFrameState } from './useCall'

/**
 * Where the call of a room shows: its native view, or, while the call is
 * drawn by the page of Meet in a frame (D657), the empty slot over which the
 * frame lies. Never both: two calls would join twice.
 *
 * Used by: ChatPaneCall, FloatingCall, EmbedCall.
 */
export function CallSurface({
  roomId,
  fills,
  layer,
  onDetach
}: {
  roomId: string
  fills: boolean | 'always'
  layer: 'room' | 'window'
  onDetach?: () => void
}): ReactElement {
  const frameState = useFrameState()
  return frameState === 'none' ? (
    <CallView roomId={roomId} fills={fills} onDetach={onDetach} />
  ) : (
    <CallFrameSlot layer={layer} />
  )
}
