// Local design system: the row of a dialog title and its action. twake-mui
// pads the title 24 px (12 px on a phone) all around and leaves 24 px above
// the content; the bar keeps the title's top padding and one 16 px gap below
// it, with no negative margin (it would pull a divider over the title). No
// left padding, so the title text starts where the content starts; 8 px on the
// right keep the X where it was.
import { type ReactElement, type ReactNode } from 'react'

import { Box } from '@linagora/twake-mui'

export function DialogTitleBar({
  children
}: {
  children: ReactNode
}): ReactElement {
  return (
    <Box
      sx={{
        display: 'flex',
        alignItems: 'center',
        pr: 1,
        // Padding on the bar, not the title: the title and the X share one
        // box, so the X is centred on the text
        pt: { xs: 1.5, md: 3 },
        pb: 2,
        // The X is taller than a small title: it must not set the row height
        '& .MuiIconButton-root': { my: -1 },
        '&& .MuiDialogTitle-root': { py: 0 },
        // The gap is the bar's; a content with dividers keeps its own padding
        '& + .MuiDialogContent-root:not(.MuiDialogContent-dividers)': {
          pt: 0
        }
      }}
    >
      {children}
    </Box>
  )
}
