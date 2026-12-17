import { type ReactElement, type ReactNode } from 'react'

import { Alert, Button } from '@linagora/twake-mui'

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
        '&:active': { filter: 'brightness(0.92)' },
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
