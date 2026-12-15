import { type ReactElement } from 'react'

import { Tooltip, Typography } from '@linagora/twake-mui'

import { splitStatusEmoji } from '@/domain/text'

import { useStatus } from './useStatus'

/**
 * The emoji a person's status starts with, beside their name; nothing when
 * the status has none. Its accessible name and its tooltip are the whole
 * status. Reads the status with `useStatus` (cached per person, fetched
 * again while shown).
 *
 * Used by: MessageItem (author of a group message), RoomListRow (direct room).
 */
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
    <Tooltip title={status}>
      <Typography
        component="span"
        role="img"
        aria-label={status}
        data-testid={testId}
      >
        {emoji}
      </Typography>
    </Tooltip>
  )
}
