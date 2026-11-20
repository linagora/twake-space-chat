// Local design system: a text too long for its line, cut in its middle so
// that what tells it apart stays in view (Emil skills audit, D632).
import { type ReactElement } from 'react'

import { Box } from '@linagora/twake-mui'

import { oneLine } from '../text'

/**
 * One line of text whose `start` gives way under an ellipsis while `end`
 * stays whole: `IMG_2025…_v12.HEIC · 4.2 MB`, `@alice.martin…:linagora.com`.
 * Two spans in a flex line: the first may shrink to nothing and cuts its
 * text, the second never shrinks. The whole text stays in the DOM, so it is
 * read and found whole.
 *
 * Used by: FileChip (the end of a file name and its size), CallStage (the
 * status after a name). A Matrix id in the members takes two lines
 * instead (`TwoLineCut`).
 */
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
