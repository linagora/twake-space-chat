import { type ReactElement } from 'react'

import { ToastHost } from '@/ui/toasts'

export const withToasts = (ui: ReactElement): ReactElement => (
  <>
    {ui}
    <ToastHost />
  </>
)
