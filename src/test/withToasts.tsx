import { type ReactElement } from 'react'

import { ToastHost } from '@/ui/toasts'

/**
 * A screen beside what the app mounts once for its toasts, so that a spec
 * sees a toast wherever the screen asks for it to be drawn. The toast specs
 * render through this alone.
 */
export const withToasts = (ui: ReactElement): ReactElement => (
  <>
    {ui}
    <ToastHost />
  </>
)
