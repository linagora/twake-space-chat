// Local design system: a file about to be sent, shown before it goes, with a
// caption to write under it. Candidate for twake-ui.
import {
  useId,
  useRef,
  useState,
  type ReactElement,
  type SyntheticEvent
} from 'react'

import {
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  TextField
} from '@linagora/twake-mui'

import { SuggestionList } from '../Composer/SuggestionList'
import {
  type ComposerSuggestion,
  type ComposerTrigger
} from '../Composer/types'
import { useSuggestions } from '../Composer/useSuggestions'

export interface AttachmentDialogProps {
  /** « Send photo.png ». */
  title: string
  /** The image about to be sent; null for any other file. */
  imageSrc: string | null
  captionLabel: string
  cancelLabel: string
  sendLabel: string
  /** The caption to start from: what was typed in the composer. */
  initialCaption?: string
  /** People after « @ », as in the composer. */
  triggers?: readonly ComposerTrigger[]
  /** `picked`: the suggestions chosen while writing the caption. */
  onSend: (caption: string, picked: readonly ComposerSuggestion[]) => void
  onCancel: () => void
}

export function AttachmentDialog({
  title,
  imageSrc,
  captionLabel,
  cancelLabel,
  sendLabel,
  initialCaption = '',
  triggers = [],
  onSend,
  onCancel
}: AttachmentDialogProps): ReactElement {
  const titleId = useId()
  const [caption, setCaption] = useState(initialCaption)
  const [caret, setCaret] = useState(initialCaption.length)
  const [picked, setPicked] = useState<ComposerSuggestion[]>([])
  const input = useRef<HTMLInputElement>(null)
  const suggestions = useSuggestions({
    triggers,
    text: caption,
    caret,
    apply: (next, position) => {
      setCaption(next)
      setCaret(position)
      requestAnimationFrame(() => {
        input.current?.focus()
        input.current?.setSelectionRange(position, position)
      })
    },
    onPicked: suggestion => {
      setPicked(current => [...current, suggestion])
    }
  })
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
          onSend(caption.trim(), picked)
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
          <Box sx={{ position: 'relative' }}>
            {suggestions.suggestions.length > 0 && suggestions.kind ? (
              <SuggestionList
                id={suggestions.listId}
                kind={suggestions.kind}
                label={suggestions.label}
                query={suggestions.query}
                suggestions={suggestions.suggestions}
                activeIndex={suggestions.activeIndex}
                onPick={suggestion => {
                  suggestions.pick(suggestion)
                }}
              />
            ) : null}
            <TextField
              label={captionLabel}
              value={caption}
              fullWidth
              // The dialog exists to write it: the caret goes there, after
              // what the composer held
              autoFocus
              margin="dense"
              inputRef={(element: HTMLInputElement | null) => {
                if (element && !input.current) {
                  element.setSelectionRange(caption.length, caption.length)
                }
                input.current = element
              }}
              slotProps={{
                htmlInput: {
                  'data-testid': 'attachment-caption',
                  ...(triggers.length > 0 && {
                    'aria-autocomplete': 'list',
                    ...(suggestions.suggestions.length > 0 && {
                      'aria-controls': suggestions.listId,
                      'aria-activedescendant': `${suggestions.listId}-${String(suggestions.activeIndex)}`
                    })
                  }),
                  onSelect: (event: SyntheticEvent<HTMLInputElement>) => {
                    setCaret(event.currentTarget.selectionStart ?? 0)
                  }
                }
              }}
              onKeyDown={event => {
                // Enter picks a suggestion before it sends the form, Escape
                // closes the list and not the dialog
                if (suggestions.handleKey(event)) event.stopPropagation()
              }}
              onChange={event => {
                setCaption(event.target.value)
                setCaret(
                  event.target.selectionStart ?? event.target.value.length
                )
              }}
            />
          </Box>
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
