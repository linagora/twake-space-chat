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

export function ConfirmDialog({
  'data-testid': testId,
  open,
  title,
  text,
  confirmLabel,
  onConfirm,
  onClose,
  confirmColor = 'error'
}: {
  'data-testid': string
  open: boolean
  title: string
  text: string
  confirmLabel: string
  onConfirm: () => void
  onClose: () => void
  confirmColor?: 'error' | 'primary'
}): ReactElement | null {
  const titleId = useId()
  if (!useOpenedOnce(open)) return null
  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="small"
      aria-labelledby={titleId}
      data-testid={testId}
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
