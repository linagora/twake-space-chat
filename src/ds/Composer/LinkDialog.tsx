// Local design system: the « Add a link » dialog of the composer (D97).
import { useId, useState, type ReactElement } from 'react'

import {
  Button,
  DialogActions,
  DialogContent,
  DialogTitle,
  TextField
} from '@linagora/twake-mui'

import { normalizeUrl, type LinkTarget } from './applyFormat'
import { FlatDialog } from '../FlatDialog/FlatDialog'

export interface LinkDialogLabels {
  title: string
  textLabel: string
  urlLabel: string
  /** Under the address when it is not a web one. */
  invalidLabel: string
  confirmLabel: string
  cancelLabel: string
}

export function LinkDialog({
  target,
  labels,
  onSubmit,
  onCancel
}: {
  target: LinkTarget
  labels: LinkDialogLabels
  onSubmit: (text: string, url: string) => void
  onCancel: () => void
}): ReactElement {
  const titleId = useId()
  const [text, setText] = useState(target.text)
  const [url, setUrl] = useState(target.url)
  const address = normalizeUrl(url)
  const isInvalid = url.trim() !== '' && address === null
  return (
    <FlatDialog
      open
      onClose={onCancel}
      size="small"
      aria-labelledby={titleId}
      data-testid="link-dialog"
    >
      <form
        onSubmit={event => {
          event.preventDefault()
          if (address !== null) onSubmit(text, address)
        }}
      >
        <DialogTitle id={titleId}>{labels.title}</DialogTitle>
        <DialogContent>
          <TextField
            label={labels.textLabel}
            value={text}
            fullWidth
            margin="dense"
            autoFocus={target.text === ''}
            slotProps={{ htmlInput: { 'data-testid': 'link-text' } }}
            onChange={event => {
              setText(event.target.value)
            }}
          />
          <TextField
            label={labels.urlLabel}
            value={url}
            fullWidth
            margin="dense"
            autoFocus={target.text !== ''}
            error={isInvalid}
            helperText={isInvalid ? labels.invalidLabel : undefined}
            slotProps={{ htmlInput: { 'data-testid': 'link-url' } }}
            onChange={event => {
              setUrl(event.target.value)
            }}
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={onCancel}>{labels.cancelLabel}</Button>
          <Button
            type="submit"
            variant="contained"
            disabled={address === null}
            data-testid="link-confirm"
          >
            {labels.confirmLabel}
          </Button>
        </DialogActions>
      </form>
    </FlatDialog>
  )
}
