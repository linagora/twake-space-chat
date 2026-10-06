// Local design system: what a screen reader says when it changes (« Link
// copied », « 3 results »), never shown: the eye has it elsewhere. Always in
// the page, so that a change is heard (a region added with its text is not,
// in most screen readers). Candidate for twake-ui.
import { type ReactElement } from 'react'

import { Box } from '@linagora/twake-mui'

import { visuallyHidden } from '../visuallyHidden'

export function LiveStatus({ text }: { text: string }): ReactElement {
  return (
    <Box role="status" sx={visuallyHidden}>
      {text}
    </Box>
  )
}
