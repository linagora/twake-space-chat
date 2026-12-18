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
        pt: { xs: 1.5, md: 3 },
        pb: 2,
        '& .MuiIconButton-root': { my: -1 },
        '&& .MuiDialogTitle-root': { py: 0 },
        '& + .MuiDialogContent-root:not(.MuiDialogContent-dividers)': {
          pt: 0
        }
      }}
    >
      {children}
    </Box>
  )
}
