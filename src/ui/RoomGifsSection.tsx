import { useMutation, useQuery } from '@tanstack/react-query'
import { Fragment, useEffect } from 'react'

import { Switch } from '@linagora/twake-mui'

import { hasGifsOff } from '@/domain/room'
import { isRoomOwner } from '@/domain/roomManagement'
import { type PanelSection } from '@/ds/PanelCard/PanelCard'

import { useChatApp } from './chatAppContext'
import { describeError } from './describeError'
import { permissionsQuery, roomListQuery } from './queries'
import { useI18n } from './useI18n'

export function useGifsOff(roomId: string): boolean {
  const { app, accountKey } = useChatApp()
  const { data: rooms } = useQuery(roomListQuery(app, accountKey))
  const room = rooms?.find(entry => entry.room.id === roomId)?.room
  return room !== undefined && hasGifsOff(room)
}

export function useGifsSection(roomId: string): PanelSection | null {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const { data: rooms } = useQuery(roomListQuery(app, accountKey))
  const { data: permissions } = useQuery(
    permissionsQuery(app, accountKey, roomId)
  )
  const toggle = useMutation({
    mutationFn: async (enabled: boolean) => {
      const result = await app.rooms.setChannelGifs(roomId, enabled, 'pointer')
      if (!result.ok) throw new Error(result.error)
    }
  })
  const room = rooms?.find(entry => entry.room.id === roomId)?.room
  const isOn = room?.gifsOff !== true
  const { reset } = toggle
  useEffect(() => {
    reset()
  }, [isOn, reset])
  if (!room || room.kind === 'direct') return null

  const checked = toggle.isPending || toggle.isSuccess ? toggle.variables : isOn
  return {
    title: t('info.gifs.title'),
    content: (
      <Fragment>
        {checked ? t('info.gifs.on') : t('info.gifs.off')}
        {toggle.isError ? (
          <div role="alert">
            {t('chat.actionFailed', {
              reason: describeError(t, toggle.error.message)
            })}
          </div>
        ) : null}
      </Fragment>
    ),
    action:
      permissions !== undefined && isRoomOwner(permissions) ? (
        <Switch
          checked={checked}
          disabled={toggle.isPending}
          slotProps={{
            input: {
              'aria-label': t('info.gifs.title'),
              'data-testid': 'channel-gifs'
            } as object
          }}
          onChange={(_event, next) => {
            toggle.mutate(next)
          }}
        />
      ) : undefined
  }
}
