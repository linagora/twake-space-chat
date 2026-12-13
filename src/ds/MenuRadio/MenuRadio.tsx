// Local design system: a choice among others in a menu, the current one
// checked (or several ticked), the names of the list aligned. Candidate for twake-ui.
import { type ReactElement } from 'react'

import { Icon } from '@linagora/twake-icons'
import { ListItemIcon, ListItemText, MenuItem } from '@linagora/twake-mui'

import { Done } from '@/ds/icons'

export function MenuRadio({
  label,
  isChecked,
  isMultiple = false,
  onClick,
  ...props
}: {
  label: string
  isChecked: boolean
  /** Ticked among others that may be ticked too: a checkbox, not a radio. */
  isMultiple?: boolean
  onClick: () => void
  'data-testid'?: string
}): ReactElement {
  return (
    <MenuItem
      role={isMultiple ? 'menuitemcheckbox' : 'menuitemradio'}
      aria-checked={isChecked}
      selected={isChecked}
      onClick={onClick}
      {...props}
    >
      <ListItemIcon sx={{ visibility: isChecked ? 'visible' : 'hidden' }}>
        <Icon icon={Done} />
      </ListItemIcon>
      <ListItemText primary={label} />
    </MenuItem>
  )
}
