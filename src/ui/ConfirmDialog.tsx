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

/**
 * « Leave this room? »: an action that cannot be undone alone.
 *
 * `data-testid` names the action (`leave-room-confirm`), shared by the menus
 * that confirm the same one: `dialog_left` reads it on the root of the dialog
 * (`watchDialogs`), so it is static, never a name or an id.
 */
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
