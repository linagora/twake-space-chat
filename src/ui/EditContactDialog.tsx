import { useQueryClient } from '@tanstack/react-query'
import { useId, useState, type ReactElement } from 'react'

import {
  Alert,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  TextField
} from '@linagora/twake-mui'

import { MAX_NAME_LENGTH } from '@/domain/text'

import { ClosableDialogTitle } from './ClosableDialogTitle'
import { useChatApp } from './chatAppContext'
import { describeError } from './describeError'
import { lengthHint } from './lengthHint'
import { addressBookQuery } from './queries'
import { useI18n } from './useI18n'

/**
 * Renames a person of the address book of the user (ToM keeps no more than
 * that name: the e-mail and phone are the person's own).
 */
export function EditContactDialog({
  userId,
  contactId,
  name,
  onClose
}: {
  userId: string
  contactId: string
  name: string
  onClose: () => void
}): ReactElement {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const queryClient = useQueryClient()
  const titleId = useId()
  const [value, setValue] = useState(name)
  const [isSaving, setIsSaving] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)

  const save = async (): Promise<void> => {
    setIsSaving(true)
    const result = await app.contacts.updateContact?.(
      contactId,
      { userId, displayName: value.trim() },
      'pointer'
    )
    setIsSaving(false)
    if (result?.ok === false) {
      setProblem(
        t('settings.failed', { reason: describeError(t, result.error) })
      )
      return
    }
    void queryClient.invalidateQueries({
      queryKey: addressBookQuery(app, accountKey).queryKey
    })
    onClose()
  }

  return (
    <Dialog
      open
      size="small"
      aria-labelledby={titleId}
      data-testid="edit-contact"
      onClose={onClose}
    >
      <ClosableDialogTitle id={titleId} onClose={onClose}>
        {t('info.edit')}
      </ClosableDialogTitle>
      <DialogContent>
        <TextField
          fullWidth
          margin="normal"
          label={t('create.name')}
          value={value}
          helperText={lengthHint(value, MAX_NAME_LENGTH)}
          slotProps={{
            htmlInput: {
              maxLength: MAX_NAME_LENGTH,
              'data-testid': 'edit-contact-name'
            }
          }}
          onChange={event => {
            setValue(event.target.value)
          }}
        />
        {problem ? (
          <Alert severity="error" role="alert">
            {problem}
          </Alert>
        ) : null}
      </DialogContent>
      <DialogActions>
        <Button
          variant="contained"
          data-testid="edit-contact-save"
          disabled={isSaving || value.trim() === ''}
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
