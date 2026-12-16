import { useMutation, useQuery } from '@tanstack/react-query'
import { Fragment, type ReactElement, useEffect } from 'react'

import { Switch } from '@linagora/twake-mui'

import { isRoomOwner } from '@/domain/roomManagement'
import { type PanelSection } from '@/ds/PanelCard/PanelCard'

import { useChatApp } from './chatAppContext'
import { describeError } from './describeError'
import { permissionsQuery, roomListQuery } from './queries'
import { useI18n } from './useI18n'

function Failure({ message }: { message: string }): ReactElement {
  const { t } = useI18n()
  return (
    <div role="alert">
      {t('chat.actionFailed', { reason: describeError(t, message) })}
    </div>
  )
}

function OwnerSwitch({
  checked,
  toggle
}: {
  checked: boolean
  toggle: { isPending: boolean; mutate: (enabled: boolean) => void }
}): ReactElement {
  const { t } = useI18n()
  return (
    <Switch
      checked={checked}
      disabled={toggle.isPending}
      slotProps={{
        input: {
          'aria-label': t('info.spaceAddChannels.title'),
          'data-testid': 'space-members-add-channels'
        } as object
      }}
      onChange={(_event, next) => {
        toggle.mutate(next)
      }}
    />
  )
}

function Status({
  checked,
  error
}: {
  checked: boolean
  error: Error | null
}): ReactElement {
  const { t } = useI18n()
  return (
    <Fragment>
      {t(`info.spaceAddChannels.${checked ? 'on' : 'off'}`)}
      {error ? <Failure message={error.message} /> : null}
    </Fragment>
  )
}

/**
 * The section of the edit of a space that says whether its members may add
 * the channels they administer to it, and lets its owner change that (D950).
 * Null for anything but a space. The switch shows the wanted state until the
 * room list brings it back.
 */
export function useAddChannelsSection(roomId: string): PanelSection | null {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const { data: rooms } = useQuery(roomListQuery(app, accountKey))
  const { data: permissions } = useQuery(
    permissionsQuery(app, accountKey, roomId)
  )
  const toggle = useMutation({
    mutationFn: async (enabled: boolean) => {
      const result = await app.rooms.setMembersAddChannels(
        roomId,
        enabled,
        'pointer'
      )
      if (!result.ok) throw new Error(result.error)
    }
  })
  const room = rooms?.find(entry => entry.room.id === roomId)?.room
  const isOn = Boolean(room?.membersAddChannels)
  const { reset } = toggle
  useEffect(() => {
    reset()
  }, [isOn, reset])
  if (!room?.isSpace) return null

  // variables is undefined until the first click and after a reset (failure)
  const checked = toggle.isError ? isOn : (toggle.variables ?? isOn)
  return {
    title: t('info.spaceAddChannels.title'),
    content: <Status checked={checked} error={toggle.error} />,
    action:
      permissions && isRoomOwner(permissions) ? (
        <OwnerSwitch checked={checked} toggle={toggle} />
      ) : undefined
  }
}
