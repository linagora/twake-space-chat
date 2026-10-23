// Local design system: the fields of a form in a page of the main view, at
// most 640 px wide and centred, its button at the right edge of that column
// (Swann, Dxxx). The page around it keeps the whole width (D340): headers
// and lists are not in it.
import { type ReactElement, type ReactNode } from 'react'

import { Box } from '@linagora/twake-mui'

export function FormColumn({
  children
}: {
  children: ReactNode
}): ReactElement {
  return (
    <Box sx={{ width: '100%', maxWidth: 640, marginX: 'auto' }}>{children}</Box>
  )
}
