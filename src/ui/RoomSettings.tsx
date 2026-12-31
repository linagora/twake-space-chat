import { useState, type ReactElement } from 'react'
import { useNavigate } from 'react-router'

import { Icon, Logout } from '@linagora/twake-icons'
import { Alert } from '@linagora/twake-mui'

import { type RoomInfo } from '@/domain/message'
import { PanelAction } from '@/ds/PanelCard/PanelCard'

import { ConfirmDialog } from './ConfirmDialog'
import { useChatApp } from './chatAppContext'
import { describeError } from './describeError'
import { undoable } from './undoable'
import { useI18n } from './useI18n'

export function RoomSettings({
  info,
  titleKind,
  isOpenToAll,
  hint
}: {
  info: RoomInfo
  titleKind: 'contact' | 'space' | 'channel' | 'group'
  isOpenToAll: boolean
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
        data-testid="leave-room"
        icon={<Icon icon={Logout} />}
        label={t(
          titleKind === 'space'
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
        data-testid="leave-room-confirm"
        open={isLeaving}
        title={t('settings.leaveTitle', { name: info.name })}
        text={t(
          isOpenToAll
            ? info.memberCount > 1
              ? 'settings.leaveTextOpen'
              : 'settings.leaveTextLast'
            : 'settings.leaveText'
        )}
        confirmLabel={t('settings.leave')}
        onClose={() => {
          setIsLeaving(false)
        }}
        onConfirm={() => {
          void undoable(
            t,
            t('undo.leave', { name: info.name }),
            isPageClosing =>
              app.rooms.leaveRoom(info.roomId, 'pointer', { isPageClosing })
          ).then(result => {
            if (result.ok) void navigate('/')
            else report(result)
            return result
          })
        }}
      />
    </div>
  )
}
