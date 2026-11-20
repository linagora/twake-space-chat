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

// On the paper, the element that is the dialog (the root only holds it);
// `role` is the one MUI gives it
const PAPER = { role: 'dialog', 'data-testid': 'scheduled-edit-dialog' }

/**
 * « Edit » of a scheduled message (#1185): its words in a text area, Save
 * and Cancel. Save is off while the text is empty or unchanged. Plain local
 * state, started from the message (`initialText`).
 *
 * Used by: ScheduledMessagesView.
 */
export function ScheduledEditDialog({
  initialText,
  isBusy,
  onSave,
  onCancel
}: {
  initialText: string
  /** The request is on its way: no second one. */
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
      slotProps={{ paper: PAPER }}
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
