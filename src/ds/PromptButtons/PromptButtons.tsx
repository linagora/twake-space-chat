// Local design system: first requests to send, one button each, side by side
// under an empty conversation, with a note under them. Candidate for
// twake-ui.
import { type ReactElement } from 'react'

import { Box, Button, Typography } from '@linagora/twake-mui'

export function PromptButtons({
  label,
  prompts,
  note,
  isDisabled,
  onPick
}: {
  /** The name of the group, read by a screen reader. */
  label: string
  /** `label` on the button, `text` what a press sends. */
  prompts: readonly { key: string; label: string; text: string }[]
  /** A line under the buttons. */
  note: string
  isDisabled: boolean
  onPick: (text: string) => void
}): ReactElement {
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5, mt: 1 }}>
      <Box
        role="group"
        aria-label={label}
        sx={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'center',
          gap: 1
        }}
      >
        {prompts.map(prompt => (
          <Button
            key={prompt.key}
            variant="outlined"
            size="small"
            sx={{ borderRadius: '999px', textTransform: 'none' }}
            data-testid={`prompt-${prompt.key}`}
            disabled={isDisabled}
            onClick={() => {
              onPick(prompt.text)
            }}
          >
            {prompt.label}
          </Button>
        ))}
      </Box>
      <Typography variant="body2" color="text.secondary">
        {note}
      </Typography>
    </Box>
  )
}
