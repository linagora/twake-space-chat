// Local design system: the message composer, as in the mockups: a pill with
// « + » (attach) on the left and a round send button beside it. Candidate
// for twake-ui.
import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactElement
} from 'react'

import { Cross, Icon, Plus, Send } from '@linagora/twake-icons'
import {
  alpha,
  Box,
  IconButton,
  InputBase,
  useTheme
} from '@linagora/twake-mui'

/** What the next message does besides being sent: answer, or correct. */
export interface ComposerContext {
  /** « Replying to Pierre », « Editing ». */
  title: string
  text: string
  cancelLabel: string
  onCancel: () => void
}

export interface ComposerProps {
  placeholder: string
  attachLabel: string
  sendLabel: string
  disabled?: boolean
  context?: ComposerContext | null
  /** The text to start from; remount the composer (`key`) to apply another. */
  initialText?: string
  onSend: (text: string) => void
  /** Each change of the text, as typed (for « is typing »). */
  onTextChange?: (text: string) => void
  /** Absent: no file can be sent here, the « + » is hidden. */
  onAttach?: (file: File) => void
}

export function Composer({
  placeholder,
  attachLabel,
  sendLabel,
  disabled = false,
  context,
  initialText = '',
  onSend,
  onTextChange,
  onAttach
}: ComposerProps): ReactElement {
  const theme = useTheme()
  const [text, setText] = useState(initialText)
  const fileInput = useRef<HTMLInputElement>(null)
  const input = useRef<HTMLTextAreaElement>(null)
  const canSend = !disabled && text.trim() !== ''

  // Choosing to answer or to correct a message moves the focus here
  const contextText = context?.text
  useEffect(() => {
    if (contextText === undefined) return
    const element = input.current
    element?.focus()
    element?.setSelectionRange(element.value.length, element.value.length)
  }, [contextText])

  const send = (): void => {
    if (!canSend) return
    onSend(text)
    setText('')
  }
  const handleKey = (event: KeyboardEvent): void => {
    // Shift+Enter makes a new line
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault()
      send()
    }
    if (event.key === 'Escape' && context) {
      event.preventDefault()
      context.onCancel()
    }
  }

  return (
    <Box sx={{ px: 3, py: 2 }} data-testid="composer">
      {context ? (
        <Box
          data-testid="composer-context"
          sx={{
            display: 'flex',
            alignItems: 'center',
            gap: 1,
            mb: 1,
            pl: 1.5,
            borderLeft: 3,
            borderColor: 'primary.main'
          }}
        >
          <Box sx={{ flex: 1, minWidth: 0, typography: 'body2' }}>
            <Box sx={{ fontWeight: 500, color: 'primary.main' }}>
              {context.title}
            </Box>
            <Box
              sx={{
                color: 'text.secondary',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap'
              }}
            >
              {context.text}
            </Box>
          </Box>
          <IconButton
            size="small"
            aria-label={context.cancelLabel}
            title={context.cancelLabel}
            onClick={context.onCancel}
          >
            <Icon icon={Cross} />
          </IconButton>
        </Box>
      ) : null}
      <Box sx={{ display: 'flex', alignItems: 'flex-end', gap: 1.5 }}>
        <input
          ref={fileInput}
          type="file"
          hidden
          data-testid="composer-file"
          onChange={event => {
            const file = event.target.files?.[0]
            if (file) onAttach?.(file)
            event.target.value = ''
          }}
        />
        <Box
          sx={{
            flex: 1,
            display: 'flex',
            alignItems: 'flex-end',
            gap: 0.5,
            pl: 0.5,
            pr: 2,
            py: 0.5,
            border: 1,
            borderColor: 'divider',
            borderRadius: 6,
            backgroundColor: 'background.paper'
          }}
        >
          {onAttach ? (
            <IconButton
              size="small"
              aria-label={attachLabel}
              title={attachLabel}
              disabled={disabled}
              onClick={() => fileInput.current?.click()}
            >
              <Icon icon={Plus} />
            </IconButton>
          ) : (
            <Box sx={{ width: 8 }} />
          )}
          <InputBase
            multiline
            maxRows={8}
            fullWidth
            placeholder={placeholder}
            value={text}
            disabled={disabled}
            inputProps={{
              'aria-label': placeholder,
              'data-testid': 'composer-input'
            }}
            onChange={event => {
              setText(event.target.value)
              onTextChange?.(event.target.value)
            }}
            inputRef={input}
            onKeyDown={handleKey}
            sx={{ typography: 'body1', py: 0.75 }}
          />
        </Box>
        <IconButton
          aria-label={sendLabel}
          title={sendLabel}
          disabled={!canSend}
          data-testid="composer-send"
          onClick={send}
          sx={{
            width: 48,
            height: 48,
            color: theme.palette.common.white,
            backgroundColor: theme.palette.primary.main,
            '&:hover': { backgroundColor: theme.palette.primary.dark },
            '&.Mui-disabled': {
              color: theme.palette.common.white,
              backgroundColor: alpha(theme.palette.primary.main, 0.3)
            }
          }}
        >
          <Icon icon={Send} />
        </IconButton>
      </Box>
    </Box>
  )
}
