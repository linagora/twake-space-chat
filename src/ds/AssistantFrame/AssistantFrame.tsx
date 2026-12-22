import { type ReactElement, type ReactNode, type Ref } from 'react'

import { Box } from '@linagora/twake-mui'

export interface AssistantFrameProps {
  frameRef: Ref<HTMLDivElement>
  isReady: boolean
  header: ReactNode
  status: ReactNode
  'data-testid'?: string
}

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
