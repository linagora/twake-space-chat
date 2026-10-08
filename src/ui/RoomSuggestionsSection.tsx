import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Fragment } from 'react'

import { Switch } from '@linagora/twake-mui'

import { canBeListenedTo } from '@/domain/room'
import { type PanelSection } from '@/ds/PanelCard/PanelCard'

import { useChatApp } from './chatAppContext'
import { describeError } from './describeError'
import {
  chatKeys,
  membersQuery,
  permissionsQuery,
  roomListQuery
} from './queries'
import { useI18n } from './useI18n'

/**
 * The section of the info of a room that says whether the assistant of
 * Twake listens to it, and turns that on or off (D74): its membership is
 * both. Null for a direct chat, an encrypted room, a room outside a space,
 * or without a listener in the well-known.
 */
export function useSuggestionsSection(roomId: string): PanelSection | null {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const queryClient = useQueryClient()
  const suggestions = app.rooms.channelSuggestions
  const { data: rooms } = useQuery(roomListQuery(app, accountKey))
  const { data: members = [] } = useQuery(membersQuery(app, accountKey, roomId))
  const { data: permissions } = useQuery(
    permissionsQuery(app, accountKey, roomId)
  )
  const toggle = useMutation({
    mutationFn: async (enabled: boolean) => {
      const result = await suggestions?.set(roomId, enabled, 'pointer')
      if (!result?.ok) throw new Error(result?.error ?? 'request_failed')
    },
    onSettled: () =>
      queryClient.invalidateQueries({
        queryKey: chatKeys.members(accountKey, roomId)
      })
  })
  const room = rooms?.find(entry => entry.room.id === roomId)?.room
  if (!suggestions || !room || !canBeListenedTo(room)) return null

  const isOn = members.some(member => member.userId === suggestions.userId)
  const checked = toggle.isPending ? toggle.variables : isOn
  const canSwitch =
    permissions !== undefined && permissions.canInvite && permissions.canRemove
  return {
    title: t('info.suggestions.title'),
    content: (
      <Fragment>
        {checked ? t('info.suggestions.on') : t('info.suggestions.off')}
        {toggle.isError ? (
          <div role="alert">
            {t('chat.actionFailed', {
              reason: describeError(t, toggle.error.message)
            })}
          </div>
        ) : null}
      </Fragment>
    ),
    action: canSwitch ? (
      <Switch
        checked={checked}
        disabled={toggle.isPending}
        slotProps={{
          input: {
            'aria-label': t('info.suggestions.title'),
            'data-testid': 'channel-suggestions'
          } as object
        }}
        onChange={(_event, next) => {
          toggle.mutate(next)
        }}
      />
    ) : undefined
  }
}
