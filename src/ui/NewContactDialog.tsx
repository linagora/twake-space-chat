import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useId, useState, type ReactElement } from 'react'

import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  TextField,
  Typography
} from '@linagora/twake-mui'

import { parseMatrixUserId } from '@/domain/roomManagement'
import { MAX_NAME_LENGTH } from '@/domain/text'

import { ClosableDialogTitle } from './ClosableDialogTitle'
import { useChatApp } from './chatAppContext'
import { lengthHint } from './lengthHint'
import { addressBookQuery } from './queries'
import { useI18n } from './useI18n'

/**
 * « New contact »: a first and a last name and a Matrix id, written to the address book of
 * the user at ToM (which keeps one display name: the two names joined). Only offered with ToM (`addContact`).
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
  const [first, setFirst] = useState('')
  const [last, setLast] = useState('')
  const [problem, setProblem] = useState<string | null>(null)
  // « name:server » typed without its « @ » is read with it
  const userId = parseMatrixUserId(
    id.trim().startsWith('@') ? id : `@${id.trim()}`
  )
  const isIdWrong = id.trim() !== '' && userId === null

  const add = useMutation({
    mutationFn: async () => {
      if (!userId || !app.contacts.addContact) return
      const result = await app.contacts.addContact(
        { userId, displayName: `${first} ${last}`.trim() || userId },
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
    <Dialog
      data-testid="new-contact-dialog"
      open
      size="small"
      aria-labelledby={titleId}
      onClose={onClose}
    >
      <ClosableDialogTitle id={titleId} onClose={onClose}>
        {t('contacts.newTitle')}
      </ClosableDialogTitle>
      <DialogContent>
        <TextField
          fullWidth
          margin="normal"
          label={t('contacts.firstName')}
          value={first}
          helperText={lengthHint(first, MAX_NAME_LENGTH)}
          slotProps={{
            htmlInput: {
              maxLength: MAX_NAME_LENGTH,
              'data-testid': 'new-contact-first-name'
            }
          }}
          onChange={event => {
            setFirst(event.target.value)
          }}
        />
        <TextField
          fullWidth
          margin="normal"
          label={t('contacts.lastName')}
          value={last}
          helperText={lengthHint(last, MAX_NAME_LENGTH)}
          slotProps={{
            htmlInput: {
              maxLength: MAX_NAME_LENGTH,
              'data-testid': 'new-contact-last-name'
            }
          }}
          onChange={event => {
            setLast(event.target.value)
          }}
        />
        <TextField
          fullWidth
          margin="normal"
          label={t('contacts.matrixId')}
          placeholder="@name:server"
          value={id}
          error={isIdWrong}
          // A space when fine: the line is reserved, the buttons do not jump
          helperText={isIdWrong ? t('contacts.idInvalid') : ' '}
          slotProps={{
            htmlInput: {
              'data-testid': 'new-contact-id',
              // A Matrix id or an e-mail, not a word to fix
              autoCapitalize: 'none',
              autoCorrect: 'off',
              spellCheck: false
            }
          }}
          onChange={event => {
            setId(event.target.value)
            setProblem(null)
          }}
        />
        {problem ? (
          <Typography variant="body2" color="error" role="alert">
            {problem}
          </Typography>
        ) : null}
      </DialogContent>
      <DialogActions>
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
