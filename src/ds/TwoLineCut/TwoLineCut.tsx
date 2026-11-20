// Local design system: a text in two parts that takes a second line rather
// than lose its first part (issue #1205, completes D632).
import { type ReactElement } from 'react'

import { Box } from '@linagora/twake-mui'

import { oneLine } from '../text'

/**
 * `start` and `end` on one line while both fit: `@alice:linagora.com`. Too
 * long for the line, `end` goes under `start`, so neither hides the other:
 * `@tprudentova` then `:space.twake-dev.lin-saas.com`.
 * Two spans in a flex line that wraps: a flex item that does not fit beside
 * the first goes to the next line whole. Each is capped at the width of the
 * box and cuts its own text by an ellipsis, the last resort for a part wider
 * than the box alone. The whole text stays in the DOM, so it is read and
 * found whole.
 *
 * `MiddleCut` is the one-line form, where `start` gives way: use it where a
 * second line has no room (a file chip, a call tile).
 *
 * Used by: RoomMembers (the Matrix id of a member and of a banned person).
 */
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
        // `pre` keeps a leading space of `end`, as MiddleCut does
        sx={{ ...oneLine, whiteSpace: 'pre', flexShrink: 0, maxWidth: '100%' }}
      >
        {end}
      </Box>
    </Box>
  )
}
