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
      sx={{
        cursor: 'pointer',
        // The band is one big button: it dips under the finger
        '&:active': { filter: 'brightness(0.92)' },
        // A narrow phone: the buttons go under the label, which keeps the
        // whole width for the name of the room
        '@media (max-width: 400px)': {
          flexWrap: 'wrap',
          '& .MuiAlert-action': {
            flexBasis: '100%',
            justifyContent: 'flex-end',
            ml: 0,
            pl: 0
          }
        }
      }}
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
