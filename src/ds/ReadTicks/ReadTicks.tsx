import { type ReactElement } from 'react'

import { Box } from '@linagora/twake-mui'

import { Done, DoneAll, Schedule } from '@/ds/icons'

export interface ReadTicksProps {
  isRead: boolean
  isSending?: boolean
  label: string
  'data-testid'?: string
}

export function ReadTicks({
  isRead,
  isSending = false,
  label,
  'data-testid': testId = 'read-ticks'
}: ReadTicksProps): ReactElement {
  const Tick = isSending ? Schedule : isRead ? DoneAll : Done
  const size = isSending ? 12 : 16
  return (
    <Box
      component="span"
      role="img"
      aria-label={label}
      data-testid={testId}
      data-read={isRead}
      sx={{
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        width: 16,
        height: 16,
        flexShrink: 0,
        color: isRead ? 'primary.main' : 'text.secondary'
      }}
    >
      <Tick width={size} height={size} fill="currentColor" aria-hidden />
    </Box>
  )
}
