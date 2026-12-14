// Local design system: the pane that holds Twake Assistant, an iframe made
// by cozy-interapp in a box of ours. Candidate for twake-ui.
import { type ReactElement, type ReactNode, type Ref } from 'react'

import { Box } from '@linagora/twake-mui'

export interface AssistantFrameProps {
  /** The box the frame is made in: hand it to cozy-interapp. */
  frameRef: Ref<HTMLDivElement>
  /** The assistant is on screen: before, the frame is there but hidden. */
  isReady: boolean
  /** Above the frame; none once the assistant draws its own. */
  header: ReactNode
  /** What shows over the hidden frame: a loading mark, a failure. */
  status: ReactNode
  'data-testid'?: string
}

/**
 * Fills its pane: a header (optional), then the frame, which takes the rest
 * and every pixel of its box (width and height 100%, no border). The frame
 * stays hidden with `visibility`, not removed, until `isReady`: it needs its
 * size to start, and the status shows over its place meanwhile.
 *
 * Used by: AssistantPanel.
 */
export function AssistantFrame({
  frameRef,
  isReady,
  header,
  status,
  'data-testid': testId
}: AssistantFrameProps): ReactElement {
  return (
    <Box
      data-testid={testId}
      sx={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}
    >
      {header}
      <Box sx={{ flex: 1, minHeight: 0, position: 'relative' }}>
        <Box
          ref={frameRef}
          sx={{
            position: 'absolute',
            inset: 0,
            visibility: isReady ? 'visible' : 'hidden',
            '& iframe': { width: '100%', height: '100%', border: 0 }
          }}
        />
        {status}
      </Box>
    </Box>
  )
}
