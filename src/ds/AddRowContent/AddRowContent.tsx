// Local design system: the inside of an « Add … » row, as the « Contact list »
// of Library Twake (18880:11800): a 48 px light-blue avatar with the person-add
// icon, a 14 px medium label. Candidate for twake-ui.
import { type ReactElement } from 'react'

import { Icon, PersonAdd } from '@linagora/twake-icons'
import { Avatar, ListItemText } from '@linagora/twake-mui'

import { rem } from '@/ds/rem'

export function AddRowContent({ label }: { label: string }): ReactElement {
  return (
    <>
      <Avatar
        sx={{
          width: 48,
          height: 48,
          mr: 1,
          bgcolor: 'primary.light',
          color: 'primary.main'
        }}
      >
        <Icon icon={PersonAdd} size={18} />
      </Avatar>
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
