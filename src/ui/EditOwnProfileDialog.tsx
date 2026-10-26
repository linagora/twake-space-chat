import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useId, useState, type ReactElement } from 'react'

import {
  Alert,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  TextField
} from '@linagora/twake-mui'

import { MAX_NAME_LENGTH } from '@/domain/text'
import { PicturePicker } from '@/ds/PicturePicker/PicturePicker'
import { Stack } from '@/ds/Stack/Stack'

import { useOwnProfile } from './AppFrame'
import { ClosableDialogTitle } from './ClosableDialogTitle'
import { useChatApp } from './chatAppContext'
import { describeError } from './describeError'
import { lengthHint } from './lengthHint'
import { chatKeys, refreshAccount } from './queries'
import { useI18n } from './useI18n'
import { useMediaUrl } from './useMediaUrl'

/**
 * The user changes their name and picture (D239), as the Flutter client
 * does: the Matrix profile, each field only where the server allows it.
 */
export function EditOwnProfileDialog({
  editable,
  onClose
}: {
  editable: { name: boolean; avatar: boolean }
  onClose: () => void
}): ReactElement {
  const { t } = useI18n()
  const { app, accountKey, userId } = useChatApp()
  const queryClient = useQueryClient()
  const titleId = useId()
  const profile = useOwnProfile()
  const [name, setName] = useState(profile.name)
  const [picture, setPicture] = useState<File | null>(null)
  const [isRemoved, setIsRemoved] = useState(false)
  const [preview, setPreview] = useState<string | null>(null)
  const [isSaving, setIsSaving] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const current = useMediaUrl(profile.mxcUrl, 192)
  useEffect(() => {
    if (!picture) return undefined
    const url = URL.createObjectURL(picture)
    setPreview(url)
    return () => {
      URL.revokeObjectURL(url)
    }
  }, [picture])

  const newName = name.trim()
  const isNameChanged = editable.name && newName !== profile.name
  const isChanged = isNameChanged || picture !== null || isRemoved

  const save = async (): Promise<void> => {
    setIsSaving(true)
    setProblem(null)
    const result = await app.profile.saveOwnProfile?.(
      {
        ...(isNameChanged ? { name: newName } : {}),
        ...(picture
          ? {
              picture: {
                name: picture.name,
                mimeType: picture.type,
                data: new Uint8Array(await picture.arrayBuffer())
              }
            }
          : isRemoved
            ? { picture: null }
            : {})
      },
      'pointer'
    )
    setIsSaving(false)
    if (result?.ok === false) {
      setProblem(
        t('settings.failed', { reason: describeError(t, result.error) })
      )
      return
    }
    // The frame, the settings, the panel and the messages show the new name
    void queryClient.invalidateQueries({
      queryKey: chatKeys.ownProfile(accountKey)
    })
    void queryClient.invalidateQueries({
      queryKey: chatKeys.person(accountKey, userId)
    })
    void refreshAccount(queryClient, accountKey)
    onClose()
  }

  const shownPicture = isRemoved ? null : (preview ?? current)
  return (
    <Dialog
      open
      size="small"
      aria-labelledby={titleId}
      data-testid="edit-own-profile"
      onClose={onClose}
    >
      <ClosableDialogTitle id={titleId} onClose={onClose}>
        {t('info.edit')}
      </ClosableDialogTitle>
      <DialogContent>
        <Stack align="center" gap={1} paddingY={1}>
          {editable.avatar ? (
            <>
              <PicturePicker
                label={t('settings.avatar')}
                preview={shownPicture}
                data-testid="edit-own-profile-avatar"
                onPick={file => {
                  setPicture(file)
                  setIsRemoved(false)
                }}
              />
              {shownPicture ? (
                <Button
                  size="small"
                  data-testid="edit-own-profile-remove"
                  onClick={() => {
                    setPicture(null)
                    setIsRemoved(true)
                  }}
                >
                  {t('profileSettings.removePicture')}
                </Button>
              ) : null}
            </>
          ) : null}
        </Stack>
        {editable.name ? (
          <TextField
            fullWidth
            margin="normal"
            label={t('create.name')}
            value={name}
            helperText={lengthHint(name, MAX_NAME_LENGTH)}
            slotProps={{
              htmlInput: {
                maxLength: MAX_NAME_LENGTH,
                autoComplete: 'name',
                'data-testid': 'edit-own-profile-name'
              }
            }}
            onChange={event => {
              setName(event.target.value)
            }}
          />
        ) : null}
        {problem ? (
          <Alert severity="error" role="alert">
            {problem}
          </Alert>
        ) : null}
      </DialogContent>
      <DialogActions>
        <Button
          variant="contained"
          data-testid="edit-own-profile-save"
          disabled={isSaving || !isChanged || (editable.name && newName === '')}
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
