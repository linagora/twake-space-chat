import { type ReactElement, type ReactNode } from 'react'

import { Alert, Button } from '@linagora/twake-mui'

/** The call on a phone: a band, a press away from the call. */
export function CallBand({
  label,
  actionLabel,
  icon,
  onClick,
  leaveLabel,
  onLeave
}: {
  label: string
  actionLabel: string
  icon: ReactNode
  onClick: () => void
  /** With `onLeave`: a hang up beside Expand, which does not expand. */
  leaveLabel?: string
  onLeave?: () => void
}): ReactElement {
  return (
    <Alert
      severity="success"
      role="status"
      square
      icon={icon}
      data-testid="call-band"
      onClick={onClick}
      sx={{ cursor: 'pointer' }}
      action={
        <>
          <Button color="inherit" data-testid="call-band-expand">
            {actionLabel}
          </Button>
          {onLeave ? (
            <Button
              color="inherit"
              data-testid="leave-call"
              onClick={event => {
                event.stopPropagation()
                onLeave()
              }}
            >
              {leaveLabel}
            </Button>
          ) : null}
        </>
      }
    >
      {label}
    </Alert>
  )
}
