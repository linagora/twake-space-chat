// Local design system: a framed picture of a part of the app, drawn with its
// real components but inert: nothing in it takes the focus, is read aloud or
// reacts to the pointer. Candidate for twake-ui.
import { type ComponentProps, type ReactElement, type ReactNode } from 'react'

import { Box } from '@linagora/twake-mui'

export function InertPreview({
  children,
  ...rest
}: { children: ReactNode } & ComponentProps<'div'>): ReactElement {
  return (
    <Box
      {...rest}
      aria-hidden
      inert
      sx={{
        border: 1,
        borderColor: 'divider',
        borderRadius: 2,
        bgcolor: 'background.paper',
        overflow: 'hidden',
        pointerEvents: 'none'
      }}
    >
      {children}
    </Box>
  )
}
