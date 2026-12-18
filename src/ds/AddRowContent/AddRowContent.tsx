import { type ReactElement } from 'react'

import { Icon, PersonAdd, type IconProps } from '@linagora/twake-icons'
import { ListItemText } from '@linagora/twake-mui'

import { TintedIcon } from '@/ds/TintedIcon/TintedIcon'
import { rem } from '@/ds/rem'

export function AddRowContent({
  label,
  icon = PersonAdd
}: {
  label: string
  icon?: IconProps['icon']
}): ReactElement {
  return (
    <>
      <TintedIcon>
        <Icon icon={icon} size={18} />
      </TintedIcon>
      <ListItemText
        primary={label}
        slotProps={{
          primary: {
            sx: { fontSize: rem(14), fontWeight: 500, letterSpacing: '0.25px' }
          }
        }}
      />
    </>
  )
}
