// Local design system: a row of quick filters, one chosen at a time (All,
// Unread, Favourites...), as WhatsApp shows them above the conversations.
// Candidate for twake-ui.
import { type ReactElement } from 'react'

import { Box, Chip, useTheme } from '@linagora/twake-mui'

export interface FilterChipOption<T extends string> {
  value: T
  label: string
}

export function FilterChips<T extends string>({
  label,
  options,
  value,
  onChange,
  variant = 'filled',
  'data-testid': testId
}: {
  /** Names the group for screen readers. */
  label: string
  options: readonly FilterChipOption<T>[]
  value: T
  onChange: (value: T) => void
  /**
   * `outlined`: the chips of the Activity mockup, round pills with a line
   * around those not chosen, 8 px from the edge of the pane.
   */
  variant?: 'filled' | 'outlined'
  'data-testid'?: string
}): ReactElement {
  const palette = useTheme().vars.palette
  return (
    <Box
      role="group"
      aria-label={label}
      data-testid={testId}
      // One line that scrolls, as the mockup: six chips do not fit the pane
      sx={{
        display: 'flex',
        gap: '6px',
        px: variant === 'outlined' ? 1 : 2,
        py: 1,
        overflowX: 'auto',
        // Scrolled by a swipe or the keyboard; a bar would sit under them
        scrollbarWidth: 'none',
        flexShrink: 0
      }}
    >
      {options.map(option => (
        <Chip
          key={option.value}
          label={option.label}
          clickable
          aria-pressed={option.value === value}
          // The filter chip of the Twake Library: 32 px, filled, no border,
          // 12 px medium; the chosen one tinted blue with the blue for text
          // of the theme (AA)
          sx={{
            flexShrink: 0,
            height: 32,
            // The theme rounds every chip by 12 px with two classes
            '&&': { borderRadius: '8px' },
            fontSize: 12,
            fontWeight: 500,
            letterSpacing: '0.5px',
            color: 'text.primary',
            backgroundColor: 'background.default',
            '& .MuiChip-label': { px: 1.5 },
            ...(variant === 'outlined' && {
              '&&': { borderRadius: '100px' },
              backgroundColor: 'transparent',
              border: 1,
              borderColor: 'divider'
            }),
            ...(option.value === value && {
              borderColor: 'transparent',
              color: 'primary.dark',
              // The light blue of the dark scheme falls under AA on its tint
              '[data-theme="dark"] &': { color: 'text.primary' },
              backgroundColor: theme => theme.alpha(palette.primary.main, 0.08),
              '&:hover': {
                backgroundColor: theme =>
                  theme.alpha(palette.primary.main, 0.16)
              }
            })
          }}
          data-testid={`${testId ?? 'filter'}-${option.value}`}
          onClick={() => {
            onChange(option.value)
          }}
        />
      ))}
    </Box>
  )
}
