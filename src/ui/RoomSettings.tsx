import { useState, type ReactElement } from 'react'
import { useNavigate } from 'react-router'

import { Icon, Logout, Trash } from '@linagora/twake-icons'
import { Alert } from '@linagora/twake-mui'

import { type RoomInfo } from '@/domain/message'
import { PanelAction } from '@/ds/PanelCard/PanelCard'

import { ConfirmDialog } from './ConfirmDialog'
import { useChatApp } from './chatAppContext'
import { describeError } from './describeError'
import { useI18n } from './useI18n'

/**
 * « Leave group » / « Leave space » / « Leave channel », a red row at the end
 * of the card of the info (D188); a direct message is not left but deleted
 * (« Delete chat », D186, D225). Its name, topic and picture are in
 * `EditRoomDialog`.
 */
export function RoomSettings({
  info,
  isDirect,
  titleKind,
  isOpenToAll,
  hint
}: {
  info: RoomInfo
  isDirect: boolean
  /** What the room is, for the name of the row. */
  titleKind: 'contact' | 'space' | 'channel' | 'group'
  /** Anyone may join it again (the join rule is `public`). */
  isOpenToAll: boolean
  /** A line under the row (the danger zone of the Edit view). */
  hint?: string
}): ReactElement {
  const { t } = useI18n()
  const { app } = useChatApp()
  const navigate = useNavigate()
  const [isLeaving, setIsLeaving] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const report = (result: { ok: boolean; error?: string }): void => {
    setProblem(
      result.ok
        ? null
        : t('settings.failed', { reason: describeError(t, result.error) })
    )
  }

  return (
    <div data-testid="room-settings">
      {problem ? (
        <Alert severity="error" role="alert">
          {problem}
        </Alert>
      ) : null}
      <PanelAction
        isDanger
        hint={hint}
        data-testid={isDirect ? 'delete-chat' : 'leave-room'}
        icon={<Icon icon={isDirect ? Trash : Logout} />}
        label={t(
          isDirect
            ? 'header.deleteChat'
            : titleKind === 'space'
              ? 'settings.leaveSpace'
              : titleKind === 'channel'
                ? 'settings.leaveChannel'
                : 'settings.leaveGroup'
        )}
        onClick={() => {
          setIsLeaving(true)
        }}
      />
      <ConfirmDialog
        open={isLeaving && isDirect}
        title={t('header.deleteTitle')}
        text={t('header.deleteText')}
        confirmLabel={t('header.deleteChat')}
        onClose={() => {
          setIsLeaving(false)
        }}
        onConfirm={() => {
          void app.rooms.deleteChat(info.roomId, 'pointer').then(result => {
            if (result.ok) void navigate('/')
            else report(result)
            return result
          })
        }}
      />
      <ConfirmDialog
        open={isLeaving && !isDirect}
        title={t('settings.leaveTitle', { name: info.name })}
        text={t(
          isOpenToAll
            ? info.memberCount > 1
              ? 'settings.leaveTextOpen'
              : // Synapse cannot rejoin a room nobody is in
                'settings.leaveTextLast'
            : 'settings.leaveText'
        )}
        confirmLabel={t('settings.leave')}
        onClose={() => {
          setIsLeaving(false)
        }}
        onConfirm={() => {
          void app.rooms.leaveRoom(info.roomId, 'pointer').then(result => {
            if (result.ok) void navigate('/')
            else report(result)
            return result
          })
        }}
      />
    </div>
  )
}
