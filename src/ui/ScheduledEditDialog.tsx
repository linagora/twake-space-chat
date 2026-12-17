import { useId, useState, type ReactElement } from 'react'

import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  TextField
} from '@linagora/twake-mui'

import { type InputMethod } from '@/application/analytics/events'

import { inputOf } from './analyticsCapture'
import { useI18n } from './useI18n'

export function ScheduledEditDialog({
  initialText,
  isBusy,
  onSave,
  onCancel
}: {
  initialText: string
  isBusy: boolean
  onSave: (text: string, input: InputMethod) => void
  onCancel: () => void
}): ReactElement {
  const { t } = useI18n()
  const titleId = useId()
  const [text, setText] = useState(initialText)
  const isSame = text.trim() === '' || text === initialText
  return (
    <Dialog
      open
      onClose={onCancel}
      size="small"
      aria-labelledby={titleId}
      data-testid="scheduled-edit-dialog"
    >
      <DialogTitle id={titleId}>{t('chat.scheduledEdit')}</DialogTitle>
      <DialogContent>
        <TextField
          label={t('chat.scheduledEditText')}
          value={text}
          multiline
          maxRows={8}
          fullWidth
          margin="dense"
          slotProps={{ htmlInput: { 'data-testid': 'scheduled-edit-text' } }}
          onChange={event => {
            setText(event.target.value)
          }}
        />
      </DialogContent>
      <DialogActions>
        <Button data-testid="scheduled-edit-cancel" onClick={onCancel}>
          {t('common.cancel')}
        </Button>
        <Button
          variant="contained"
          disabled={isSame || isBusy}
          data-testid="scheduled-save"
          onClick={event => {
            onSave(text, inputOf(event.nativeEvent))
          }}
        >
          {t('chat.scheduledSave')}
        </Button>
      </DialogActions>
    </Dialog>
  )
}
