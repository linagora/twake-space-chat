import { type ReactElement } from 'react'

import { SxClasses, sxBy } from '@/ds/SxClasses'
import { Done, DoneAll, Schedule } from '@/ds/icons'

export interface ReadTicksProps {
  isRead: boolean
  isSending?: boolean
  label: string
  'data-testid'?: string
}

const tickSx = sxBy((isRead: boolean) => ({
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  width: 16,
  height: 16,
  flexShrink: 0,
  color: isRead ? 'primary.main' : 'text.secondary'
}))

export function ReadTicks({
  isRead,
  isSending = false,
  label,
  'data-testid': testId = 'read-ticks'
}: ReadTicksProps): ReactElement {
  const Tick = isSending ? Schedule : isRead ? DoneAll : Done
  const size = isSending ? 12 : 16
  return (
    <SxClasses>
      {classOf => (
        <span
          role="img"
          aria-label={label}
          data-testid={testId}
          data-read={isRead}
          className={classOf(tickSx(isRead))}
        >
          <Tick width={size} height={size} fill="currentColor" aria-hidden />
        </span>
      )}
    </SxClasses>
  )
}
