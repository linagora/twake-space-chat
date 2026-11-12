import { type ReactElement } from 'react'

import { FrameSlot } from '@/ds/CallFrame/CallFrame'

/**
 * The empty place where the call in a frame of Meet shows (D657): the frame
 * itself lives in CallFrameHost, laid over this element, because an iframe
 * that changes parent reloads and leaves the call.
 *
 * How it works: a box that takes the room the native call view would take;
 * CallFrameHost measures it at each animation frame. No role, no text: the
 * host carries the name.
 *
 * `layer` names where it is drawn, for the host to pick its z-index.
 *
 * Used by: CallSurface.
 */
export function CallFrameSlot({
  layer
}: {
  layer: 'room' | 'window'
}): ReactElement {
  return <FrameSlot layer={layer} />
}
