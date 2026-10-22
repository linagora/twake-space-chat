// Local design system: a radio group drawn as cards side by side, each with
// its radio and label on top and its own preview below. The whole card is
// the label of its radio, so a click anywhere on it chooses it.
import { type ReactElement, type ReactNode } from 'react'

import { Box, Radio, RadioGroup, Typography } from '@linagora/twake-mui'

export interface OptionCardChoice {
  value: string
  label: string
  testId: string
  preview: ReactNode
}

export function OptionCards({
  choices,
  value,
  onChange,
  label
}: {
  choices: readonly OptionCardChoice[]
  value: string
  onChange: (value: string) => void
  label: string
}): ReactElement {
  return (
    <RadioGroup
      aria-label={label}
      value={value}
      onChange={(_event, next) => {
        onChange(next)
      }}
      sx={{
        display: 'grid',
        gap: 2,
        gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' },
        alignItems: 'start'
      }}
    >
      {choices.map(choice => (
        <Box
          key={choice.value}
          component="label"
          sx={{
            display: 'flex',
            flexDirection: 'column',
            gap: 1,
            cursor: 'pointer',
            minWidth: 0
          }}
        >
          <Box sx={{ display: 'flex', alignItems: 'center' }}>
            <Radio
              value={choice.value}
              slotProps={{ input: { 'data-testid': choice.testId } as object }}
            />
            <Typography>{choice.label}</Typography>
          </Box>
          {choice.preview}
        </Box>
      ))}
    </RadioGroup>
  )
}
