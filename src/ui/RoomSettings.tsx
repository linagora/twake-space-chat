import { useQuery } from '@tanstack/react-query'
import { useRef, useState, type ReactElement } from 'react'
import { useNavigate } from 'react-router'

import { Alert, Button, TextField } from '@linagora/twake-mui'

import { type RoomInfo } from '@/domain/message'
import { SectionTitle } from '@/ds/SectionTitle/SectionTitle'
import { Stack } from '@/ds/Stack/Stack'

import { ConfirmDialog } from './ConfirmDialog'
import { useChatApp } from './chatAppContext'
import { describeError } from './describeError'
import { permissionsQuery } from './queries'
import { useI18n } from './useI18n'

/** Name, topic and avatar for who may change them; leaving for everyone. */
export function RoomSettings({ info }: { info: RoomInfo }): ReactElement {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const navigate = useNavigate()
  const avatarInput = useRef<HTMLInputElement>(null)
  const [name, setName] = useState(info.name)
  const [topic, setTopic] = useState(info.description ?? '')
  const [isLeaving, setIsLeaving] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const { data: permissions } = useQuery(
    permissionsQuery(app, accountKey, info.roomId)
  )
  const report = (result: { ok: boolean; error?: string }): void => {
    setProblem(
      result.ok
        ? null
        : t('settings.failed', { reason: describeError(t, result.error) })
    )
  }

  return (
    <Stack data-testid="room-settings">
      {permissions?.canEditSettings ? (
        <>
          <SectionTitle>{t('settings.title')}</SectionTitle>
          <Stack paddingX={2} paddingY={1} gap={1.5}>
            <TextField
              size="small"
              label={t('create.name')}
              value={name}
              slotProps={{ htmlInput: { 'data-testid': 'settings-name' } }}
              onChange={event => {
                setName(event.target.value)
              }}
              onBlur={() => {
                if (name.trim() === info.name) return
                void app.rooms
                  .saveRoomSettings(info.roomId, { name }, 'keyboard')
                  .then(result => {
                    report(result)
                    return result
                  })
              }}
            />
            <TextField
              size="small"
              label={t('create.topic')}
              value={topic}
              multiline
              onChange={event => {
                setTopic(event.target.value)
              }}
              onBlur={() => {
                if (topic.trim() === (info.description ?? '')) return
                void app.rooms
                  .saveRoomSettings(info.roomId, { topic }, 'keyboard')
                  .then(result => {
                    report(result)
                    return result
                  })
              }}
            />
            <input
              ref={avatarInput}
              type="file"
              accept="image/*"
              hidden
              onChange={event => {
                const file = event.target.files?.[0]
                event.target.value = ''
                if (!file) return
                void file
                  .arrayBuffer()
                  .then(buffer =>
                    app.rooms.saveRoomAvatar(
                      info.roomId,
                      {
                        name: file.name,
                        mimeType: file.type,
                        data: new Uint8Array(buffer)
                      },
                      'pointer'
                    )
                  )
                  .then(result => {
                    report(result)
                    return result
                  })
              }}
            />
            <Button size="small" onClick={() => avatarInput.current?.click()}>
              {t('settings.avatar')}
            </Button>
          </Stack>
        </>
      ) : null}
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
        text={t('settings.leaveText')}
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
