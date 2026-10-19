// Local design system: the small text button that opens a menu of choices,
// its current value and a chevron (the role of a member). Candidate for
// twake-ui.
import { type ComponentProps, type ReactElement } from 'react'

import { Icon } from '@linagora/twake-icons'
import { ButtonBase } from '@linagora/twake-mui'

import { ExpandMore } from '@/ds/icons'

export function MenuButton({
  children,
  ...props
}: ComponentProps<typeof ButtonBase>): ReactElement {
  return (
    <ButtonBase
      aria-haspopup="menu"
      sx={{ gap: 0.5, typography: 'caption', color: 'text.secondary' }}
      {...props}
    >
      {children}
      <Icon icon={ExpandMore} size={16} />
    </ButtonBase>
  )
}
