import { type ReactElement } from 'react'

import { Box } from '@linagora/twake-mui'

import { oneLine } from '../text'
import { visuallyHidden } from '../visuallyHidden'

export function MiddleCut({
  start,
  end
}: {
  start: string
  end: string
}): ReactElement {
  return (
    <Box component="span" sx={{ display: 'flex', minWidth: 0 }}>
      <Box component="span" sx={{ minWidth: 0, ...oneLine }}>
        {start}
      </Box>
      <Box component="span" sx={{ flexShrink: 0, whiteSpace: 'pre' }}>
        {end}
      </Box>
    </Box>
  )
}

const KEPT_END = 8

export function FileNameCut({
  name,
  after = '',
  keep = KEPT_END
}: {
  name: string
  after?: string
  keep?: number
}): ReactElement {
  const letters = Array.from(name)
  return (
    <Box
      component="span"
      sx={{ display: 'flex', minWidth: 0, position: 'relative' }}
    >
      <Box component="span" sx={{ ...visuallyHidden, userSelect: 'none' }}>
        {name + after}
      </Box>
      <Box component="span" aria-hidden sx={{ display: 'flex', minWidth: 0 }}>
        <MiddleCut
          start={letters.slice(0, -keep).join('')}
          end={letters.slice(-keep).join('') + after}
        />
      </Box>
    </Box>
  )
}
