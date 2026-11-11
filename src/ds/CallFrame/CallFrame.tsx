// Local design system: the two elements of the call drawn by the page of Meet
// in a frame (D657). The host is the one element the iframe lives in, laid
// over the slot, an empty box where the call shows.
import { type ReactElement, type Ref } from 'react'

import { Box } from '@linagora/twake-mui'

/**
 * The element the frame is drawn in. Starts hidden; its position and size are
 * written straight into its style by the caller at each animation frame, so
 * a move costs no React render and no Emotion class. Its layer is written
 * the same way, since it follows the slot.
 */
export function FrameHost({
  ref,
  label
}: {
  ref: Ref<HTMLDivElement>
  label: string
}): ReactElement {
  return (
    <div
      ref={ref}
      data-testid="call-frame-host"
      role="region"
      aria-label={label}
      style={{ position: 'fixed', visibility: 'hidden' }}
    />
  )
}

/**
 * The empty place the host is laid over: no role, no text. Its `layer` tells
 * the host how high to lie: over the room, or over the window of the call.
 */
export function FrameSlot({
  layer
}: {
  layer: 'room' | 'window'
}): ReactElement {
  return (
    <Box
      data-testid="call-frame-slot"
      data-layer={layer}
      sx={{ flex: 1, minWidth: 0, minHeight: 0 }}
    />
  )
}
