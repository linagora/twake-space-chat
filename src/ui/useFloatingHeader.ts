import { useState } from 'react'

import { PANE_HEADER_HEIGHT } from '@/ds/PaneHeader/PaneHeader'

export function useFloatingHeader(
  isFramed: boolean,
  isInCall: boolean
): { isFloating: boolean; height: number; setHeight: (px: number) => void } {
  const [height, setHeight] = useState<number>(PANE_HEADER_HEIGHT.comfortable)
  return { isFloating: !isFramed && !isInCall, height, setHeight }
}
