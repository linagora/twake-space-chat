// Local design system: one action of the selection bar or header. Candidate
// for twake-ui.
import { type ReactElement } from 'react'

import { Icon, type Share } from '@linagora/twake-icons'
import { Button, useMediaQuery, useTheme } from '@linagora/twake-mui'

import { IconAction } from '../IconAction/IconAction'

/**
 * One action of the selection bar; in the header on a phone (below `md`) it
 * folds to an `IconAction`, whose name shows in a tooltip.
 *
 * How it works: `useMediaQuery` picks one of the two renderings, so a test id
 * is never in the DOM twice.
 * Used by: MessageSelectionBar.
 */
export function BarButton({
  label,
  icon,
  isInHeader,
  color = 'inherit',
  ...rest
}: {
  label: string
  icon: typeof Share
  isInHeader: boolean
  color?: 'inherit' | 'error'
  disabled?: boolean
  'data-testid': string
  onClick: () => void
}): ReactElement {
  const isNarrow = useMediaQuery(useTheme().breakpoints.down('md'))
  const iconNode = <Icon icon={icon} size={isInHeader ? 20 : 16} />
  if (isInHeader && isNarrow) {
    return (
      <IconAction label={label} size="small" color={color} {...rest}>
        {iconNode}
      </IconAction>
    )
  }
  return (
    <Button
      size="small"
      color={color}
      aria-label={label}
      startIcon={iconNode}
      sx={isInHeader ? { minWidth: 0 } : undefined}
      {...rest}
    >
      {label}
    </Button>
  )
}
