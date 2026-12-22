import { useQuery } from '@tanstack/react-query'
import { type ReactElement } from 'react'

import { Typography } from '@linagora/twake-mui'

import { useChatApp } from './chatAppContext'
import { roomAccessQuery } from './queries'
import { useI18n } from './useI18n'

export function AccessLine({
  roomId,
  isHidden,
  color
}: {
  roomId: string
  isHidden: boolean
  color?: 'inherit'
}): ReactElement | null {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const { data } = useQuery({
    ...roomAccessQuery(app, accountKey, roomId),
    enabled: !isHidden
  })
  if (isHidden || !data) return null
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
