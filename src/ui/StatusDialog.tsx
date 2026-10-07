import { useQueryClient } from '@tanstack/react-query'
import { useState, type ReactElement } from 'react'

import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  TextField,
  Typography
} from '@linagora/twake-mui'

import { useChatApp } from './chatAppContext'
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
  const [isSaving, setIsSaving] = useState(false)
  const value = text ?? current ?? ''

  const save = async (next: string | null): Promise<void> => {
    if (!app.setStatus) return
    setIsSaving(true)
    const result = await app.setStatus(next, 'pointer')
    setIsSaving(false)
    if (!result.ok) {
      setProblem(t('status.failed', { reason: result.error }))
      return
    }
    await queryClient.invalidateQueries({
      queryKey: ['status', accountKey, userId]
    })
    onClose()
  }

  return (
    <Dialog open size="small" aria-labelledby="status-title" onClose={onClose}>
      <DialogTitle id="status-title">{t('status.title')}</DialogTitle>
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
            if (event.key === 'Enter') void save(value)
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
            void save(null)
          }}
        >
          {t('status.clear')}
        </Button>
        <Button onClick={onClose}>{t('common.cancel')}</Button>
        <Button
          variant="contained"
          data-testid="status-save"
          disabled={isSaving}
          onClick={() => {
            void save(value)
          }}
        >
          {t('status.save')}
        </Button>
      </DialogActions>
    </Dialog>
  )
}
