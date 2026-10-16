import { useEffect, useId, useRef, useState, type ReactElement } from 'react'

import {
  Alert,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  TextField
} from '@linagora/twake-mui'

import { type RoomInfo } from '@/domain/message'
import { NameAvatar } from '@/ds/NameAvatar/NameAvatar'
import { Stack } from '@/ds/Stack/Stack'
import { ToggleRow } from '@/ds/ToggleRow/ToggleRow'

import { useChatApp } from './chatAppContext'
import { describeError } from './describeError'
import { useI18n } from './useI18n'
import { useMediaUrl } from './useMediaUrl'

/**
 * The picture, name and description of a room, changed and saved at once
 * (D104), and its encryption, turned on for good (D203). A direct
 * conversation keeps the name and picture of the other person: only its
 * encryption.
 */
export function EditRoomDialog({
  info,
  isDirect = false,
  isEncrypted = false,
  canEncrypt = false,
  onClose
}: {
  info: RoomInfo
  isDirect?: boolean
  isEncrypted?: boolean
  canEncrypt?: boolean
  onClose: () => void
}): ReactElement {
  const { t } = useI18n()
  const { app } = useChatApp()
  const titleId = useId()
  const avatarInput = useRef<HTMLInputElement>(null)
  const [name, setName] = useState(info.name)
  const [topic, setTopic] = useState(info.description ?? '')
  const [picture, setPicture] = useState<File | null>(null)
  const [preview, setPreview] = useState<string | null>(null)
  const [encrypt, setEncrypt] = useState(isEncrypted)
  const [isSaving, setIsSaving] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const current = useMediaUrl(info.avatarUrl, 192)
  useEffect(() => {
    if (!picture) return undefined
    const url = URL.createObjectURL(picture)
    setPreview(url)
    return () => {
      URL.revokeObjectURL(url)
    }
  }, [picture])

  const save = async (): Promise<void> => {
    setIsSaving(true)
    const results = []
    if (name.trim() !== info.name) {
      results.push(
        await app.rooms.saveRoomSettings(info.roomId, { name }, 'pointer')
      )
    }
    if (topic.trim() !== (info.description ?? '')) {
      results.push(
        await app.rooms.saveRoomSettings(info.roomId, { topic }, 'pointer')
      )
    }
    if (picture) {
      results.push(
        await app.rooms.saveRoomAvatar(
          info.roomId,
          {
            name: picture.name,
            mimeType: picture.type,
            data: new Uint8Array(await picture.arrayBuffer())
          },
          'pointer'
        )
      )
    }
    if (encrypt && !isEncrypted) {
      results.push(await app.rooms.encryptRoom(info.roomId, 'pointer'))
    }
    setIsSaving(false)
    const failed = results.find(result => !result.ok)
    if (failed) {
      setProblem(
        t('settings.failed', { reason: describeError(t, failed.error) })
      )
    } else onClose()
  }

  return (
    <Dialog
      open
      size="small"
      aria-labelledby={titleId}
      data-testid="edit-room"
      onClose={onClose}
    >
      <DialogTitle id={titleId}>{t('info.edit')}</DialogTitle>
      <DialogContent>
        {isDirect ? null : (
          <>
            <Stack align="center" gap={1.5} paddingY={1}>
              <NameAvatar
                name={name || info.name}
                size={96}
                src={preview ?? current ?? undefined}
              />
              <input
                ref={avatarInput}
                type="file"
                accept="image/*"
                hidden
                data-testid="edit-room-avatar-input"
                onChange={event => {
                  const file = event.target.files?.[0]
                  event.target.value = ''
                  if (file) setPicture(file)
                }}
              />
              <Button
                size="small"
                data-testid="edit-room-avatar"
                onClick={() => avatarInput.current?.click()}
              >
                {t('settings.avatar')}
              </Button>
            </Stack>
            <TextField
              fullWidth
              margin="normal"
              label={t('create.name')}
              value={name}
              slotProps={{ htmlInput: { 'data-testid': 'edit-room-name' } }}
              onChange={event => {
                setName(event.target.value)
              }}
            />
            <TextField
              fullWidth
              multiline
              minRows={2}
              margin="normal"
              label={t('create.topic')}
              value={topic}
              slotProps={{ htmlInput: { 'data-testid': 'edit-room-topic' } }}
              onChange={event => {
                setTopic(event.target.value)
              }}
            />
          </>
        )}
        {canEncrypt || isEncrypted ? (
          <ToggleRow
            label={t('create.encrypted')}
            help={t('info.encryptedHelp')}
            checked={encrypt}
            disabled={isEncrypted}
            data-testid="edit-room-encrypted"
            onChange={setEncrypt}
          />
        ) : null}
        {problem ? (
          <Alert severity="error" role="alert">
            {problem}
          </Alert>
        ) : null}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>{t('common.cancel')}</Button>
        <Button
          variant="contained"
          data-testid="edit-room-save"
          disabled={isSaving || name.trim() === ''}
          onClick={() => {
            void save()
          }}
        >
          {t('info.save')}
        </Button>
      </DialogActions>
    </Dialog>
  )
}
