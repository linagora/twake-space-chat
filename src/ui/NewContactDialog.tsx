import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useId, useState, type ReactElement } from 'react'

import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  TextField,
  Typography
} from '@linagora/twake-mui'

import { parseMatrixUserId } from '@/domain/roomManagement'

import { useChatApp } from './chatAppContext'
import { addressBookQuery } from './queries'
import { useI18n } from './useI18n'

/**
 * « New contact »: a Matrix id and a name, written to the address book of
 * the user at ToM. Only offered with ToM (`addContact`).
 */
export function NewContactDialog({
  onClose,
  onAdded
}: {
  onClose: () => void
  onAdded: () => void
}): ReactElement {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const queryClient = useQueryClient()
  const titleId = useId()
  const [id, setId] = useState('')
  const [name, setName] = useState('')
  const [problem, setProblem] = useState<string | null>(null)
  const userId = parseMatrixUserId(id)
  const isIdWrong = id.trim() !== '' && userId === null

  const add = useMutation({
    mutationFn: async () => {
      if (!userId || !app.contacts.addContact) return
      const result = await app.contacts.addContact(
        { userId, displayName: name.trim() || userId },
        'pointer'
      )
      if (!result.ok) throw new Error(result.error)
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: addressBookQuery(app, accountKey).queryKey
      })
      onAdded()
      onClose()
    },
    onError: () => {
      setProblem(t('contacts.addFailed'))
    }
  })

  return (
    <Dialog open size="small" aria-labelledby={titleId} onClose={onClose}>
      <DialogTitle id={titleId}>{t('contacts.newTitle')}</DialogTitle>
      <DialogContent>
        <TextField
          fullWidth
          margin="normal"
          label={t('contacts.matrixId')}
          placeholder="@name:server"
          value={id}
          error={isIdWrong}
          helperText={isIdWrong ? t('contacts.idInvalid') : undefined}
          slotProps={{ htmlInput: { 'data-testid': 'new-contact-id' } }}
          onChange={event => {
            setId(event.target.value)
            setProblem(null)
          }}
        />
        <TextField
          fullWidth
          margin="normal"
          label={t('contacts.name')}
          value={name}
          slotProps={{ htmlInput: { 'data-testid': 'new-contact-name' } }}
          onChange={event => {
            setName(event.target.value)
          }}
        />
        {problem ? (
          <Typography variant="body2" color="error" role="alert">
            {problem}
          </Typography>
        ) : null}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>{t('common.cancel')}</Button>
        <Button
          variant="contained"
          data-testid="new-contact-save"
          disabled={userId === null || add.isPending}
          onClick={() => {
            add.mutate()
          }}
        >
          {t('contacts.save')}
        </Button>
      </DialogActions>
    </Dialog>
  )
}
