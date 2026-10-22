// Local design system: a switch with its label and a line under it saying
// what it does, the switch at the end, an icon before the label if given.
// Disabled = locked: the switch is faded with a lock, the text is not.
// Candidate for twake-ui.
import { type ReactElement, type ReactNode } from 'react'

import { Lock } from '@linagora/twake-icons'
import { Box, Switch, Typography } from '@linagora/twake-mui'

import { Stack } from '@/ds/Stack/Stack'

export function ToggleRow({
  label,
  help,
  icon,
  checked,
  disabled = false,
  'data-testid': testId,
  onChange
}: {
  label: string
  help?: string
  /** Before the label, as the toggles of « Create a group » (Figma). */
  icon?: ReactNode
  checked: boolean
  disabled?: boolean
  'data-testid'?: string
  onChange: (checked: boolean) => void
}): ReactElement {
  // A plain label, not a FormControlLabel: that one fades its texts with a
  // disabled switch. Locked: only the switch fades, with a lock in its thumb
  // (Swann, 2026-10-22)
  return (
    <Box
      component="label"
      sx={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'flex-start'
      }}
    >
      <Stack direction="row" gap={2} align="start">
        {icon ? (
          <Box
            component="span"
            aria-hidden
            sx={{ display: 'flex', pt: 0.5, color: 'text.secondary' }}
          >
            {icon}
          </Box>
        ) : null}
        <Stack>
          <Typography variant="body1">{label}</Typography>
          {help ? (
            <Typography variant="caption" color="text.secondary">
              {help}
            </Typography>
          ) : null}
        </Stack>
      </Stack>
      <Switch
        checked={checked}
        disabled={disabled}
        icon={disabled ? Lock : undefined}
        slotProps={{ input: { 'data-testid': testId } as object }}
        onChange={(_event, value) => {
          onChange(value)
        }}
      />
    </Box>
  )
}
