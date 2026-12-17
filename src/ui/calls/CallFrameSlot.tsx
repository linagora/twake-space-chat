import { type ReactElement } from 'react'

import { FrameSlot } from '@/ds/CallFrame/CallFrame'

export function CallFrameSlot({
  layer
}: {
  layer: 'room' | 'window'
}): ReactElement {
  return <FrameSlot layer={layer} />
}
