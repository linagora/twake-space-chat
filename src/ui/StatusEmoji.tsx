import { type ReactElement } from 'react'

import { Tooltip, Typography } from '@linagora/twake-mui'

import { splitStatusEmoji } from '@/domain/text'

import { useStatus } from './useStatus'

export function StatusEmoji({
  userId,
  'data-testid': testId
}: {
  userId: string
  'data-testid': string
}): ReactElement | null {
  const status = useStatus(userId)
  if (status === null) return null
  const { emoji } = splitStatusEmoji(status)
  if (emoji === null) return null
  return (
    <Tooltip title={status} placement="right">
      <Typography
        component="span"
        variant="inherit"
        role="img"
        aria-label={status}
        data-testid={testId}
      >
        {emoji}
      </Typography>
    </Tooltip>
  )
}
