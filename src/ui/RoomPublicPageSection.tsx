import { useMutation, useQuery } from '@tanstack/react-query'
import { Fragment, useEffect } from 'react'

import { Switch } from '@linagora/twake-mui'

import { canHavePublicPage, isRoomOwner } from '@/domain/roomManagement'
import { type PanelSection } from '@/ds/PanelCard/PanelCard'

import { useChatApp } from './chatAppContext'
import { describeError } from './describeError'
import { permissionsQuery, roomListQuery } from './queries'
import { useI18n } from './useI18n'

/**
 * The section of the info of a channel that says whether it has a public web
 * page, and lets its owner turn that on or off (D178). Null for a room the
 * page cannot show: a direct chat, a room on invitation, an encrypted room, a
 * space, or one whose history only its members read. The switch shows the
 * wanted state until the room list brings it back.
 */
export function usePublicPageSection(roomId: string): PanelSection | null {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const { data: rooms } = useQuery(roomListQuery(app, accountKey))
  const { data: permissions } = useQuery(
    permissionsQuery(app, accountKey, roomId)
  )
  const toggle = useMutation({
    mutationFn: async (enabled: boolean) => {
      const result = await app.rooms.setChannelPublicPage(
        roomId,
        enabled,
        'pointer'
      )
      if (!result.ok) throw new Error(result.error)
    }
  })
  const room = rooms?.find(entry => entry.room.id === roomId)?.room
  const isOn = room?.hasPublicPage === true
  const { reset } = toggle
  useEffect(() => {
    reset()
  }, [isOn, reset])
  if (!room || !canHavePublicPage(room)) return null

  const checked = toggle.isPending || toggle.isSuccess ? toggle.variables : isOn
  return {
    title: t('info.publicPage.title'),
    content: (
      <Fragment>
        {checked ? t('info.publicPage.on') : t('info.publicPage.off')}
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
              'aria-label': t('info.publicPage.title'),
              'data-testid': 'channel-public-page'
            } as object
          }}
          onChange={(_event, next) => {
            toggle.mutate(next)
          }}
        />
      ) : undefined
  }
}
