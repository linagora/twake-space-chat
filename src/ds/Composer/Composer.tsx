// Local design system: the message composer. Candidate for twake-ui.
import { useRef, useState, type KeyboardEvent, type ReactElement } from 'react'

import { Attachment, Icon, Send } from '@linagora/twake-icons'
import { Box, IconButton, InputBase } from '@linagora/twake-mui'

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
  const [text, setText] = useState('')
  const fileInput = useRef<HTMLInputElement>(null)

  const send = (): void => {
    if (text.trim() === '') return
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
      sx={{
        display: 'flex',
        alignItems: 'flex-end',
        gap: 1,
        px: 2,
        py: 1.5,
        borderTop: 1,
        borderColor: 'divider'
      }}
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
      <IconButton
        aria-label={attachLabel}
        title={attachLabel}
        disabled={disabled}
        onClick={() => fileInput.current?.click()}
      >
        <Icon icon={Attachment} />
      </IconButton>
      <InputBase
        multiline
        maxRows={6}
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
        sx={{
          border: 1,
          borderColor: 'divider',
          borderRadius: 6,
          px: 2,
          py: 0.5
        }}
      />
      <IconButton
        color="primary"
        aria-label={sendLabel}
        title={sendLabel}
        disabled={disabled || text.trim() === ''}
        data-testid="composer-send"
        onClick={send}
      >
        <Icon icon={Send} />
      </IconButton>
    </Box>
  )
}
