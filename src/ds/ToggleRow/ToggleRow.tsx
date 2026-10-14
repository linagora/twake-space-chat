// Local design system: a switch with its label and a line under it saying
// what it does, the switch at the end. Candidate for twake-ui.
import { type ReactElement } from 'react'

import { FormControlLabel, Switch, Typography } from '@linagora/twake-mui'

import { Stack } from '@/ds/Stack/Stack'

export function ToggleRow({
  label,
  help,
  checked,
  disabled = false,
  'data-testid': testId,
  onChange
}: {
  label: string
  help?: string
  checked: boolean
  disabled?: boolean
  'data-testid'?: string
  onChange: (checked: boolean) => void
}): ReactElement {
  return (
    <FormControlLabel
      labelPlacement="start"
      disabled={disabled}
      sx={{ justifyContent: 'space-between', mx: 0, alignItems: 'flex-start' }}
      control={
        <Switch
          checked={checked}
          slotProps={{ input: { 'data-testid': testId } as object }}
          onChange={(_event, value) => {
            onChange(value)
          }}
        />
      }
      label={
        <Stack>
          <Typography variant="body1">{label}</Typography>
          {help ? (
            <Typography variant="caption" color="text.secondary">
              {help}
            </Typography>
          ) : null}
        </Stack>
      }
    />
  )
}
