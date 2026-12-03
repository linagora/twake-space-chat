// Local design system: the « Add a link » dialog of the composer (D97).
import { useId, useState, type ReactElement } from 'react'

import { Cross, Icon } from '@linagora/twake-icons'
import {
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  TextField
} from '@linagora/twake-mui'

import { IconAction } from '@/ds/IconAction/IconAction'

import { normalizeUrl, type LinkTarget } from './applyFormat'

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
    <Dialog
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
        <Box sx={{ display: 'flex', alignItems: 'center', pr: 2 }}>
          <DialogTitle id={titleId} sx={{ flex: 1, minWidth: 0 }}>
            {labels.title}
          </DialogTitle>
          <IconAction
            label={labels.cancelLabel}
            data-testid="link-dialog-close"
            onClick={onCancel}
          >
            <Icon icon={Cross} />
          </IconAction>
        </Box>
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
            // A space when fine: the line is reserved, the buttons do not jump
            helperText={isInvalid ? labels.invalidLabel : ' '}
            slotProps={{ htmlInput: { 'data-testid': 'link-url' } }}
            onChange={event => {
              setUrl(event.target.value)
            }}
          />
        </DialogContent>
        <DialogActions>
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
    </Dialog>
  )
}
