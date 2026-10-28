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

import { ClosableDialogTitle } from './ClosableDialogTitle'
import { useChatApp } from './chatAppContext'
import { describeError } from './describeError'
import { chatKeys } from './queries'
import { useI18n } from './useI18n'
import { useStatus } from './useStatus'

/** The user writes their status, or clears it (D54). */
export function StatusDialog({
  onClose
}: {
  onClose: () => void
}): ReactElement {
  const { t } = useI18n()
  const { app, accountKey, userId } = useChatApp()
  const queryClient = useQueryClient()
  const current = useStatus(userId)
  // The field starts from the saved status once it is read
  const [text, setText] = useState<string | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const titleId = useId()
  const value = text ?? current ?? ''

  const save = useMutation({
    mutationFn: async (next: string | null) =>
      app.profile.setStatus?.(next, 'pointer'),
    onSuccess: async result => {
      if (!result) return
      if (!result.ok) {
        setProblem(
          t('status.failed', { reason: describeError(t, result.error) })
        )
        return
      }
      await queryClient.invalidateQueries({
        queryKey: chatKeys.status(accountKey, userId)
      })
      onClose()
    }
  })
  const isSaving = save.isPending

  return (
    <Dialog open size="small" aria-labelledby={titleId} onClose={onClose}>
      <ClosableDialogTitle id={titleId} onClose={onClose}>
        {t('status.title')}
      </ClosableDialogTitle>
      <DialogContent>
        <TextField
          fullWidth
          margin="normal"
          label={t('status.field')}
          placeholder={t('status.placeholder')}
          value={value}
          // A longer status is cut by setStatus
          slotProps={{ htmlInput: { 'data-testid': 'status-field' } }}
          onChange={event => {
            setText(event.target.value)
          }}
          onKeyDown={event => {
            if (event.key === 'Enter') save.mutate(value)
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
          data-testid="status-clear"
          disabled={isSaving || current === null}
          onClick={() => {
            save.mutate(null)
          }}
        >
          {t('status.clear')}
        </Button>
        <Button
          variant="contained"
          data-testid="status-save"
          disabled={isSaving}
          onClick={() => {
            save.mutate(value)
          }}
        >
          {t('status.save')}
        </Button>
      </DialogActions>
    </Dialog>
  )
}
