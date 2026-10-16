import { useMutation, useQuery } from '@tanstack/react-query'
import { Fragment, useEffect } from 'react'

import { Switch } from '@linagora/twake-mui'

import { offersScribe } from '@/domain/room'
import { isRoomOwner } from '@/domain/roomManagement'
import { type PanelSection } from '@/ds/PanelCard/PanelCard'

import { useChatApp } from './chatAppContext'
import { describeError } from './describeError'
import { permissionsQuery, roomListQuery } from './queries'
import { useI18n } from './useI18n'

/** The room lists the Scribe among its tools (D210); false while unknown. */
export function useOffersScribe(roomId: string): boolean {
  const { app, accountKey } = useChatApp()
  const { data: rooms } = useQuery(roomListQuery(app, accountKey))
  const room = rooms?.find(entry => entry.room.id === roomId)?.room
  return room !== undefined && offersScribe(room)
}

/**
 * The section of the info of an encrypted channel that says whether its
 * Scribe works, which sends a draft outside the encryption, and lets its
 * owner turn it on or off (D210). Null elsewhere. The switch shows the wanted
 * state until the room list brings it back.
 */
export function useScribeSection(roomId: string): PanelSection | null {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const { data: rooms } = useQuery(roomListQuery(app, accountKey))
  const { data: permissions } = useQuery(
    permissionsQuery(app, accountKey, roomId)
  )
  const toggle = useMutation({
    mutationFn: async (enabled: boolean) => {
      const result = await app.rooms.setChannelScribe(
        roomId,
        enabled,
        'pointer'
      )
      if (!result.ok) throw new Error(result.error)
    }
  })
  const room = rooms?.find(entry => entry.room.id === roomId)?.room
  const isOn = room?.scribeOn === true
  const { reset } = toggle
  useEffect(() => {
    reset()
  }, [isOn, reset])
  if (
    !app.scribe ||
    !room ||
    room.kind === 'direct' ||
    room.isSpace ||
    room.isEncrypted !== true
  ) {
    return null
  }

  const checked = toggle.isPending || toggle.isSuccess ? toggle.variables : isOn
  return {
    title: t('info.scribe.title'),
    content: (
      <Fragment>
        {checked ? t('info.scribe.on') : t('info.scribe.off')}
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
              'aria-label': t('info.scribe.title'),
              'data-testid': 'channel-scribe'
            } as object
          }}
          onChange={(_event, next) => {
            toggle.mutate(next)
          }}
        />
      ) : undefined
  }
}
