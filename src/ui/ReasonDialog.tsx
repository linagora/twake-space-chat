import { useId, useState, type ReactElement } from 'react'

import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  TextField
} from '@linagora/twake-mui'

import { ClosableDialogTitle } from './ClosableDialogTitle'

/**
 * A destructive action that takes an optional reason: ban a member, report a
 * room. `data-testid` names the action on the root of the dialog, read by
 * `dialog_left` (`watchDialogs`): static, never a name or an id.
 */
export function ReasonDialog({
  'data-testid': testId,
  title,
  text,
  label,
  confirmLabel,
  onConfirm,
  onClose
}: {
  'data-testid': string
  title: string
  text: string
  label: string
  confirmLabel: string
  onConfirm: (reason: string) => void
  onClose: () => void
}): ReactElement {
  const [reason, setReason] = useState('')
  const titleId = useId()
  return (
    <Dialog
      open
      size="small"
      aria-labelledby={titleId}
      data-testid={testId}
      onClose={onClose}
    >
      <ClosableDialogTitle id={titleId} onClose={onClose}>
        {title}
      </ClosableDialogTitle>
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
