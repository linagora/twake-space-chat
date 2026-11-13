// Local design system: the two elements of the call drawn by the page of Meet
// in a frame (D657). The host is the one element the iframe lives in, laid
// over the slot, an empty box where the call shows.
import { type ReactElement, type ReactNode, type Ref } from 'react'

import { Box, Stack } from '@linagora/twake-mui'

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

/** The column that holds the bar of Chat above the slot (D664). */
export function FrameColumn({
  children
}: {
  children: ReactNode
}): ReactElement {
  return (
    <Box
      sx={{
        display: 'flex',
        flexDirection: 'column',
        flex: 1,
        minWidth: 0,
        minHeight: 0
      }}
    >
      {children}
    </Box>
  )
}

/** The row of buttons of the bar of Chat, on the right. */
export function FrameBar({ children }: { children: ReactNode }): ReactElement {
  return (
    <Stack
      direction="row"
      spacing={1}
      // The body of a detached call lets every click through to the frame (D571);
      // the bar is Chat's and takes its own.
      sx={{ justifyContent: 'flex-end', p: 1, pointerEvents: 'auto' }}
    >
      {children}
    </Stack>
  )
}
