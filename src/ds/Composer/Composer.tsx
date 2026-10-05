// Local design system: the message composer, as in the mockups: a pill with
// « + » (attach) on the left and a round send button beside it. Candidate
// for twake-ui.
import { useRef, useState, type KeyboardEvent, type ReactElement } from 'react'

import { Icon, Plus, Send } from '@linagora/twake-icons'
import {
  alpha,
  Box,
  IconButton,
  InputBase,
  useTheme
} from '@linagora/twake-mui'

export interface ComposerProps {
  placeholder: string
  attachLabel: string
  sendLabel: string
  disabled?: boolean
  onSend: (text: string) => void
  onAttach: (file: File) => void
}

export function Composer({
  placeholder,
  attachLabel,
  sendLabel,
  disabled = false,
  onSend,
  onAttach
}: ComposerProps): ReactElement {
  const theme = useTheme()
  const [text, setText] = useState('')
  const fileInput = useRef<HTMLInputElement>(null)
  const canSend = !disabled && text.trim() !== ''

  const send = (): void => {
    if (!canSend) return
    onSend(text)
    setText('')
  }
  const sendOnEnter = (event: KeyboardEvent): void => {
    // Shift+Enter makes a new line
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault()
      send()
    }
  }

  return (
    <Box
      sx={{ display: 'flex', alignItems: 'flex-end', gap: 1.5, px: 3, py: 2 }}
      data-testid="composer"
    >
      <input
        ref={fileInput}
        type="file"
        hidden
        data-testid="composer-file"
        onChange={event => {
          const file = event.target.files?.[0]
          if (file) onAttach(file)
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
        <IconButton
          size="small"
          aria-label={attachLabel}
          title={attachLabel}
          disabled={disabled}
          onClick={() => fileInput.current?.click()}
        >
          <Icon icon={Plus} />
        </IconButton>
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
          }}
          onKeyDown={sendOnEnter}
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
  )
}
