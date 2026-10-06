// Local design system: a file about to be sent, shown before it goes, with a
// caption to write under it. Candidate for twake-ui.
import { useId, useState, type ReactElement } from 'react'

import {
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  TextField
} from '@linagora/twake-mui'

export interface AttachmentDialogProps {
  /** « Send photo.png ». */
  title: string
  /** The image about to be sent; null for any other file. */
  imageSrc: string | null
  captionLabel: string
  cancelLabel: string
  sendLabel: string
  onSend: (caption: string) => void
  onCancel: () => void
}

export function AttachmentDialog({
  title,
  imageSrc,
  captionLabel,
  cancelLabel,
  sendLabel,
  onSend,
  onCancel
}: AttachmentDialogProps): ReactElement {
  const titleId = useId()
  const [caption, setCaption] = useState('')
  return (
    <Dialog
      open
      onClose={onCancel}
      size="small"
      aria-labelledby={titleId}
      data-testid="attachment-dialog"
    >
      <form
        onSubmit={event => {
          event.preventDefault()
          onSend(caption.trim())
        }}
      >
        <DialogTitle id={titleId} sx={{ overflowWrap: 'anywhere' }}>
          {title}
        </DialogTitle>
        <DialogContent>
          {imageSrc ? (
            <Box
              component="img"
              src={imageSrc}
              // The title names it
              alt=""
              data-testid="attachment-image"
              sx={{
                display: 'block',
                maxWidth: '100%',
                maxHeight: 320,
                objectFit: 'contain',
                mx: 'auto',
                mb: 2,
                borderRadius: 2
              }}
            />
          ) : null}
          <TextField
            label={captionLabel}
            value={caption}
            fullWidth
            // The dialog exists to write it: the caret goes there
            autoFocus
            margin="dense"
            slotProps={{ htmlInput: { 'data-testid': 'attachment-caption' } }}
            onChange={event => {
              setCaption(event.target.value)
            }}
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={onCancel}>{cancelLabel}</Button>
          <Button
            type="submit"
            variant="contained"
            data-testid="attachment-send"
          >
            {sendLabel}
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  )
}
