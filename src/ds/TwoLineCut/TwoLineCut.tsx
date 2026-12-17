import { type ReactElement } from 'react'

import { Box } from '@linagora/twake-mui'

import { oneLine } from '../text'

export function TwoLineCut({
  start,
  end
}: {
  start: string
  end: string
}): ReactElement {
  return (
    <Box
      component="span"
      sx={{ display: 'flex', flexWrap: 'wrap', minWidth: 0 }}
    >
      <Box component="span" sx={{ ...oneLine, minWidth: 0, maxWidth: '100%' }}>
        {start}
      </Box>
      <Box
        component="span"
        sx={{ ...oneLine, whiteSpace: 'pre', flexShrink: 0, maxWidth: '100%' }}
      >
        {end}
      </Box>
    </Box>
  )
}
