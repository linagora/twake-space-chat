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
