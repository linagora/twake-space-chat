import { useQuery } from '@tanstack/react-query'
import { type ReactElement } from 'react'

import { Typography } from '@linagora/twake-mui'

import { useChatApp } from './chatAppContext'
import { roomAccessQuery } from './queries'
import { useI18n } from './useI18n'

/**
 * Who may join the room, under « N members » in the header of its info, for
 * every member (not only the one who may change it, see RoomEditPanel).
 *
 * Reads `roomAccessQuery` (TanStack Query); draws nothing while the read is
 * pending, when it fails, or in a direct message.
 *
 * Used by: InfoPanel (both heroes).
 */
export function AccessLine({
  roomId,
  isDirect,
  color
}: {
  roomId: string
  isDirect: boolean
  color?: 'inherit'
}): ReactElement | null {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const { data } = useQuery({
    ...roomAccessQuery(app, accountKey, roomId),
    enabled: !isDirect
  })
  if (isDirect || !data) return null
  return (
    <Typography
      variant="body1"
      color={color ?? 'text.secondary'}
      data-testid="info-access-line"
    >
      {t(`info.accessLine.${data.joinRule}`)}
    </Typography>
  )
}
