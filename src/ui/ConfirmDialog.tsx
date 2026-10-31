import { useId, type ReactElement } from 'react'

import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText
} from '@linagora/twake-mui'

import { useOpenedOnce } from '@/ds/useOpenedOnce'

import { ClosableDialogTitle } from './ClosableDialogTitle'

/** « Leave this room? »: an action that cannot be undone alone. */
export function ConfirmDialog({
  open,
  title,
  text,
  confirmLabel,
  onConfirm,
  onClose,
  confirmColor = 'error'
}: {
  open: boolean
  title: string
  text: string
  confirmLabel: string
  onConfirm: () => void
  onClose: () => void
  /** `primary` for an action that gives something back (unblock). */
  confirmColor?: 'error' | 'primary'
}): ReactElement | null {
  const titleId = useId()
  // Built at its first opening: a screen holds several, closed
  if (!useOpenedOnce(open)) return null
  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="small"
      aria-labelledby={titleId}
    >
      <ClosableDialogTitle id={titleId} onClose={onClose}>
        {title}
      </ClosableDialogTitle>
      <DialogContent>
        <DialogContentText>{text}</DialogContentText>
      </DialogContent>
      <DialogActions>
        <Button
          variant="contained"
          color={confirmColor}
          data-testid="confirm"
          onClick={() => {
            onClose()
            onConfirm()
          }}
        >
          {confirmLabel}
        </Button>
      </DialogActions>
    </Dialog>
  )
}
