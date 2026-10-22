// Local design system: the row of a dialog title and its action. twake-mui
// leaves 24 px under the title and 24 px above the content; the bar keeps one
// 16 px gap between them.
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
        px: 1,
        // The content below starts 24 px lower: 8 px of that is taken back
        mb: -1,
        // The X is taller than a small title: it must not set the row height
        '& .MuiIconButton-root': { my: -1 },
        '&& .MuiDialogTitle-root': { pb: 0 }
      }}
    >
      {children}
    </Box>
  )
}
