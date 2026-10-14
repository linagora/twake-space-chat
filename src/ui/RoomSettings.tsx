import { useState, type ReactElement } from 'react'
import { useNavigate } from 'react-router'

import { Alert, Button } from '@linagora/twake-mui'

import { type RoomInfo } from '@/domain/message'
import { Stack } from '@/ds/Stack/Stack'

import { ConfirmDialog } from './ConfirmDialog'
import { useChatApp } from './chatAppContext'
import { describeError } from './describeError'
import { useI18n } from './useI18n'

/** Leaving the room; its name, topic and picture are in `EditRoomDialog`. */
export function RoomSettings({
  info,
  isOpenToAll
}: {
  info: RoomInfo
  /** Anyone may join it again (the join rule is `public`). */
  isOpenToAll: boolean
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
    <Stack data-testid="room-settings">
      {problem ? (
        <Alert severity="error" role="alert">
          {problem}
        </Alert>
      ) : null}
      <Stack paddingX={2} paddingY={1}>
        <Button
          color="error"
          data-testid="leave-room"
          onClick={() => {
            setIsLeaving(true)
          }}
        >
          {t('settings.leave')}
        </Button>
      </Stack>
      <ConfirmDialog
        open={isLeaving}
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
    </Stack>
  )
}
