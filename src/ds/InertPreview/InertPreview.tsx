// Local design system: a framed picture of a part of the app, drawn with its
// real components but inert: nothing in it takes the focus, is read aloud or
// reacts to the pointer. Candidate for twake-ui.
//
// The picture is drawn at 80 % (Clément, 2026-12-02) with CSS `zoom`, not
// `transform: scale`, so that the layout takes the smaller size too.
// `src/app/textScale.tsx` rules `zoom` out for the whole app, because menus and
// tooltips are placed from window coordinates and then open away from their
// button. Nothing opens inside an inert preview, so it is safe here.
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
        pointerEvents: 'none',
        zoom: 0.8
      }}
    >
      {children}
    </Box>
  )
}
