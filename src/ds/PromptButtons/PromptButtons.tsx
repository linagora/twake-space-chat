import { type ReactElement } from 'react'

import { Box, Button, Typography } from '@linagora/twake-mui'

export function PromptButtons({
  label,
  prompts,
  note,
  isDisabled,
  onPick
}: {
  label: string
  prompts: readonly { key: string; label: string; text: string }[]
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
