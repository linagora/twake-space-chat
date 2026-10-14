// Local design system: a row of quick filters, one chosen at a time (All,
// Unread, Favourites...), as WhatsApp shows them above the conversations.
// Candidate for twake-ui.
import { type ReactElement } from 'react'

import { Box, Chip } from '@linagora/twake-mui'

export interface FilterChipOption<T extends string> {
  value: T
  label: string
}

export function FilterChips<T extends string>({
  label,
  options,
  value,
  onChange,
  'data-testid': testId
}: {
  /** Names the group for screen readers. */
  label: string
  options: readonly FilterChipOption<T>[]
  value: T
  onChange: (value: T) => void
  'data-testid'?: string
}): ReactElement {
  return (
    <Box
      role="group"
      aria-label={label}
      data-testid={testId}
      // One line that scrolls, as the mockup: six chips do not fit the pane
      sx={{ display: 'flex', gap: 0.5, px: 2, py: 0.5, overflowX: 'auto' }}
    >
      {options.map(option => (
        <Chip
          key={option.value}
          size="small"
          label={option.label}
          clickable
          color={option.value === value ? 'primary' : 'default'}
          variant={option.value === value ? 'filled' : 'outlined'}
          aria-pressed={option.value === value}
          data-testid={`${testId ?? 'filter'}-${option.value}`}
          onClick={() => {
            onChange(option.value)
          }}
        />
      ))}
    </Box>
  )
}
