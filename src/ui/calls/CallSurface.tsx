import { type ReactElement } from 'react'

import { FrameColumn } from '@/ds/CallFrame/CallFrame'

import { CallView } from '../lazyPanels'
import { CallFrameSlot } from './CallFrameSlot'
import { FrameCallBar } from './FrameCallBar'
import { useFrameState } from './useCall'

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
    <FrameColumn>
      <FrameCallBar onDetach={onDetach} />
      <CallFrameSlot layer={layer} />
    </FrameColumn>
  )
}
