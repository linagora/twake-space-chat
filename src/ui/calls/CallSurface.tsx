import { type ReactElement } from 'react'

import { FrameColumn } from '@/ds/CallFrame/CallFrame'

import { CallView } from '../lazyPanels'
import { CallFrameSlot } from './CallFrameSlot'
import { FrameCallBar } from './FrameCallBar'
import { useFrameState } from './useCall'

/**
 * Where the call of a room shows: its native view, or, while the call is
 * drawn by the page of Meet in a frame (D657), the empty slot over which the
 * frame lies, under a bar of Chat with Leave and Detach (D664). Never both: two calls would join twice.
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
    // The bar is a sibling of the slot, never inside it nor the host: the
    // host lies over the slot alone, so the bar is never covered (D664)
    <FrameColumn>
      <FrameCallBar onDetach={onDetach} />
      <CallFrameSlot layer={layer} />
    </FrameColumn>
  )
}
