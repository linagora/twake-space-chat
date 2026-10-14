// Local design system: a full-width light-blue band under a header, with an
// icon and one action (« Add Victor to contacts »). Candidate for twake-ui.
import { type ReactElement, type ReactNode } from 'react'

import { Alert } from '@linagora/twake-mui'

export function ActionBanner({
  icon,
  children,
  ...props
}: {
  icon: ReactNode
  children: ReactNode
  'data-testid'?: string
}): ReactElement {
  return (
    <Alert
      severity="info"
      square
      icon={icon}
      sx={{ justifyContent: 'center', '& .MuiAlert-message': { p: 0 } }}
      {...props}
    >
      {children}
    </Alert>
  )
}
