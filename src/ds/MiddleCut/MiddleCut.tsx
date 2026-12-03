// Local design system: a text too long for its line, cut in its middle so
// that what tells it apart stays in view (Emil skills audit, D632).
import { type ReactElement } from 'react'

import { Box } from '@linagora/twake-mui'

import { oneLine } from '../text'
import { visuallyHidden } from '../visuallyHidden'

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

/** The end of a name kept in view: its extension and version tell files apart. */
const KEPT_END = 8

/**
 * A file name cut in its middle: all but its last `keep` characters (8 by
 * default) give way under an ellipsis, `after` (a size) stays beside the end.
 *
 * Used by: FileChip, AttachmentStrip, OutgoingAttachment, SharedContent.
 */
export function FileNameCut({
  name,
  after = '',
  keep = KEPT_END
}: {
  name: string
  after?: string
  keep?: number
}): ReactElement {
  // By code point: an emoji at the cut is never split in two
  const letters = Array.from(name)
  return (
    // Positioned, so that the hidden text (absolute) never adds a scroll
    <Box
      component="span"
      sx={{ display: 'flex', minWidth: 0, position: 'relative' }}
    >
      {/* The two drawn pieces are flex items, made blocks: read apart, they
          give « n otes.txt ». One text for assistive technology instead. */}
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
