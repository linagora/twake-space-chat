import { type ReactElement, type ReactNode } from 'react'

import { Box } from '@linagora/twake-mui'

export function FormColumn({
  children
}: {
  children: ReactNode
}): ReactElement {
  return (
    <Box sx={{ width: '100%', maxWidth: 680, marginX: 'auto' }}>{children}</Box>
  )
}
