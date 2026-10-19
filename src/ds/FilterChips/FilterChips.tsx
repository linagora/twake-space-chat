// Local design system: a row of quick filters, one chosen at a time (All,
// Unread, Favourites...), as WhatsApp shows them above the conversations.
// Candidate for twake-ui.
import { type ReactElement } from 'react'

import { Box, Chip, useTheme } from '@linagora/twake-mui'

export interface FilterChipOption<T extends string> {
  value: T
  label: string
  /** The press of the right button or the menu key on the chip. */
  onContextMenu?: (anchor: HTMLElement) => void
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
  const palette = useTheme().vars.palette
  return (
    <Box
      role="group"
      aria-label={label}
      data-testid={testId}
      // On a second line when they do not fit, as the « List table » of
      // Library Twake: no scroll bar under the chips
      sx={{
        display: 'flex',
        flexWrap: 'wrap',
        gap: '6px',
        px: 2,
        py: 1,
        flexShrink: 0
      }}
    >
      {options.map(option => (
        <Chip
          key={option.value}
          label={option.label}
          clickable
          variant={option.value === value ? 'filled' : 'outlined'}
          aria-pressed={option.value === value}
          // The « chip » of Library Twake (232:14205): a pill of 32 px with a
          // line around, 12 px medium; the chosen one filled light blue, its
          // text the blue for text of the theme (AA)
          sx={{
            height: 32,
            // The theme rounds every chip by 12 px with two classes
            '&&': { borderRadius: '100px' },
            fontSize: 12,
            fontWeight: 500,
            letterSpacing: '0.5px',
            color: 'text.primary',
            borderColor: 'divider',
            '& .MuiChip-label': { px: 1.5 },
            ...(option.value === value && {
              color: 'primary.dark',
              // The light blue of the dark scheme falls under AA on its tint
              '[data-theme="dark"] &': { color: 'text.primary' },
              backgroundColor: theme => theme.alpha(palette.primary.main, 0.16),
              '&:hover': {
                backgroundColor: theme =>
                  theme.alpha(palette.primary.main, 0.24)
              }
            })
          }}
          data-testid={`${testId ?? 'filter'}-${option.value}`}
          onClick={() => {
            onChange(option.value)
          }}
          onContextMenu={
            option.onContextMenu
              ? event => {
                  event.preventDefault()
                  option.onContextMenu?.(event.currentTarget)
                }
              : undefined
          }
        />
      ))}
    </Box>
  )
}
