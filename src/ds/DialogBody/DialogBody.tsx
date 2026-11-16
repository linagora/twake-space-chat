// Local design system: the scrolling body of a dialog between its two
// dividers, with the same padding on its four sides (4 units, 32 px
// from the model) where twake-mui gives less above and below.
// Candidate for twake-ui.
import { type ReactElement, type ReactNode } from 'react'

import { DialogContent } from '@linagora/twake-mui'

export function DialogBody({
  children
}: {
  children: ReactNode
}): ReactElement {
  return (
    <DialogContent dividers sx={{ p: 4 }}>
      {children}
    </DialogContent>
  )
}
