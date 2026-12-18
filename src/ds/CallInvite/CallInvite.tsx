import { type ReactElement, type ReactNode } from 'react'

import { Box, Dialog, Typography, keyframes } from '@linagora/twake-mui'

import { IconAction } from '@/ds/IconAction/IconAction'
import { CANNOT_HOVER } from '@/ds/hover'
import { CallEnd, CallHandset } from '@/ds/icons'
import { clampLines } from '@/ds/text'

const ring = keyframes`
  0% { transform: scale(1); opacity: 0.5; }
  100% { transform: scale(1.6); opacity: 0; }
`

function CallAction({
  label,
  color,
  isDecline = false,
  disabled = false,
  onClick,
  'data-testid': testId
}: {
  label: string
  color: 'error' | 'success'
  isDecline?: boolean
  disabled?: boolean
  onClick: () => void
  'data-testid'?: string
}): ReactElement {
  return (
    <Box
      sx={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: 1
      }}
    >
      <IconAction
        label={label}
        data-testid={testId}
        disabled={disabled}
        onClick={onClick}
        sx={{
          width: 64,
          height: 64,
          '&.MuiButtonBase-root.MuiIconButton-root': { borderRadius: '50%' },
          color: `${color}.contrastText`,
          backgroundColor: `${color}.main`,
          '&:hover': {
            backgroundColor: `${color}.dark`,
            [CANNOT_HOVER]: { backgroundColor: `${color}.main` }
          }
        }}
      >
        {isDecline ? (
          <CallEnd width={30} height={30} fill="currentColor" aria-hidden />
        ) : (
          <CallHandset width={28} height={28} fill="currentColor" aria-hidden />
        )}
      </IconAction>
      <Typography variant="body2" aria-hidden>
        {label}
      </Typography>
    </Box>
  )
}

export function CallInvite({
  open,
  name,
  avatar,
  subtitle,
  declineLabel,
  answerLabel,
  onDecline,
  onAnswer,
  isAnswering = false,
  'data-testid': testId,
  answerTestId,
  declineTestId
}: {
  open: boolean
  name: string
  avatar: ReactNode
  subtitle: string
  declineLabel: string
  answerLabel: string
  onDecline: () => void
  onAnswer: () => void
  isAnswering?: boolean
  'data-testid': string
  answerTestId?: string
  declineTestId?: string
}): ReactElement {
  return (
    <Dialog
      open={open}
      onClose={onDecline}
      aria-labelledby="call-invite-name"
      aria-describedby="call-invite-subtitle"
      data-testid={testId}
      slotProps={{
        paper: {
          'data-testid': `${testId}-card`,
          sx: {
            borderRadius: '24px',
            width: 'auto',
            minWidth: 'min(320px, calc(100% - 32px))',
            px: 4,
            py: 5
          }
          // The paper slot type has no data-* keys; MUI spreads them on the element
        } as object
      }}
    >
      <Box
        sx={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: 1.5,
          textAlign: 'center'
        }}
      >
        <Box
          sx={{
            position: 'relative',
            mb: 1,
            '&::before, &::after': {
              content: '""',
              position: 'absolute',
              inset: 0,
              borderRadius: '50%',
              backgroundColor: 'success.main',
              animation: `${ring} 1.6s ease-out infinite`
            },
            '&::after': { animationDelay: '0.8s' },
            '@media (prefers-reduced-motion: reduce)': {
              '&::before, &::after': { animation: 'none', opacity: 0 }
            },
            '& > *': { position: 'relative', zIndex: 1 }
          }}
        >
          {avatar}
        </Box>
        <Typography
          id="call-invite-name"
          variant="h4"
          component="h2"
          title={name}
          sx={clampLines(2)}
        >
          {name}
        </Typography>
        <Typography
          id="call-invite-subtitle"
          variant="body2"
          color="text.secondary"
        >
          {subtitle}
        </Typography>
        <Box sx={{ display: 'flex', gap: 6, mt: 3 }}>
          <CallAction
            label={declineLabel}
            color="error"
            isDecline
            data-testid={declineTestId}
            onClick={onDecline}
          />
          <CallAction
            label={answerLabel}
            color="success"
            disabled={isAnswering}
            data-testid={answerTestId}
            onClick={onAnswer}
          />
        </Box>
      </Box>
    </Dialog>
  )
}
