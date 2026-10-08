import { useId, useState, type ReactElement } from 'react'

import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  TextField
} from '@linagora/twake-mui'

import { useI18n } from './useI18n'

/** A destructive action that takes an optional reason: ban a member, report a room. */
export function ReasonDialog({
  title,
  text,
  label,
  confirmLabel,
  onConfirm,
  onClose
}: {
  title: string
  text: string
  label: string
  confirmLabel: string
  onConfirm: (reason: string) => void
  onClose: () => void
}): ReactElement {
  const { t } = useI18n()
  const [reason, setReason] = useState('')
  const titleId = useId()
  return (
    <Dialog open size="small" aria-labelledby={titleId} onClose={onClose}>
      <DialogTitle id={titleId}>{title}</DialogTitle>
      <DialogContent>
        <DialogContentText>{text}</DialogContentText>
        <TextField
          fullWidth
          multiline
          minRows={2}
          margin="normal"
          label={label}
          value={reason}
          slotProps={{ htmlInput: { 'data-testid': 'reason' } }}
          onChange={event => {
            setReason(event.target.value)
          }}
        />
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>{t('common.cancel')}</Button>
        <Button
          variant="contained"
          color="error"
          data-testid="confirm"
          onClick={() => {
            onClose()
            onConfirm(reason)
          }}
        >
          {confirmLabel}
        </Button>
      </DialogActions>
    </Dialog>
  )
}
